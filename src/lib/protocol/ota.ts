/**
 * Firmware upgrade over OP 0x0F, as captured from the vendor tool on real hardware:
 * capability → START → (device) READY → DATA… → EOT(CRC-32) → REBOOT → (device) UPGRADE_RESULT.
 * The guitar unpacks and flashes every chip itself; OTA_UNPACK / OTA_UPGRADE_DEV are not sent.
 * The session owns the serial port while it runs and bypasses the paced editing queue.
 */
import type { FirmwarePackage } from '../firmwarePackage';
import { encodeFrame, FrameDecoder, type Frame } from './frame';
import { ackMessage } from './xmos';

export const OTA_OP = 0x0f;
export const OTA_CMD = { capability: 0x00, start: 0x01, ready: 0x02, data: 0x03, eot: 0x04, abort: 0x05, reboot: 0x06, result: 0x09 } as const;
export const OTA_HOST_ID = 0x07;
export const OTA_DEVICE_ID = 0x02;
/** The vendor tool always announces this name, whatever the local file is called. */
export const OTA_FILE_NAME = 'firmware.pkg';
/** Frame length is u16 and the 4-byte packet number is part of the payload. */
const OTA_MAX_CHUNK = 32764;

export type OtaTiming = { ack: number; start: number; ready: number; eot: number; silence: number; retries: number; retryGap: number };
/** silence: the guitar was silent for ~105 s while unpacking, so wait well beyond that between progress reports. */
export const OTA_TIMING: OtaTiming = { ack: 2000, start: 5000, ready: 30000, eot: 10000, silence: 180000, retries: 3, retryGap: 500 };

export type OtaStage = 'prepare' | 'transfer' | 'verify' | 'unpack' | 'install' | 'done';
export type OtaProgress = { stage: OtaStage; packet: number; packets: number; percent: number };

export class OtaError extends Error {
  constructor(message: string, readonly detail = '', readonly cancelled = false) { super(message); }
}

export function otaStartPayload(size: number): Uint8Array {
  const out = new Uint8Array(4 + 32);
  new DataView(out.buffer).setUint32(0, size, true);
  out.set(new TextEncoder().encode(OTA_FILE_NAME), 4);
  return out;
}

/** u32 packet number (from 0) + one chunk; the last chunk is zero-padded to full length. */
export function otaDataPayload(data: Uint8Array, chunk: number, packet: number): Uint8Array {
  const out = new Uint8Array(4 + chunk);
  new DataView(out.buffer).setUint32(0, packet, true);
  out.set(data.subarray(packet * chunk, (packet + 1) * chunk), 4);
  return out;
}

export function otaEotPayload(crc: number): Uint8Array {
  const out = new Uint8Array(4);
  new DataView(out.buffer).setUint32(0, crc, true);
  return out;
}

type Report = { target: number; percent: number; done: boolean; result: number; code: number };

export class OtaSession {
  private decoder = new FrameDecoder();
  private idx = 0;
  private expected: { cmd: number; idx: number } | null = null;
  private reply: Frame | null = null;
  private ready: Frame | null = null;
  private reports: Report[] = [];
  private reportCount = 0;
  private failure: OtaError | null = null;
  private wake: (() => void) | null = null;
  private eotSent = false;
  private rebootSent = false;
  private linkLost = false;
  private finished = false;
  private state: OtaProgress = { stage: 'prepare', packet: 0, packets: 0, percent: 0 };

  constructor(
    private write: (bytes: Uint8Array) => Promise<void>,
    private onProgress: (progress: OtaProgress) => void = () => {},
    private timing: OtaTiming = OTA_TIMING,
  ) {}

  /** True once the guitar has been told to flash itself: it must stay powered from here on. */
  get flashing() { return this.rebootSent; }

  receive(chunk: Uint8Array) {
    for (const f of this.decoder.push(chunk)) {
      if (f.op !== OTA_OP || f.target !== OTA_HOST_ID) continue;
      const isReply = (f.flags & 0x80) !== 0;
      if (!isReply && f.cmd === OTA_CMD.ready) this.ready = f; // may overtake the START ACK
      else if (!isReply && f.cmd === OTA_CMD.abort) this.fail(new OtaError('琴端中止了升级'));
      else if (!isReply && f.cmd === OTA_CMD.result && f.payload.length >= 6) {
        const p = f.payload;
        this.reports.push({ target: p[0] ?? 0, percent: p[1] ?? 0, done: p[2] === 1, result: p[3] ?? 0, code: (p[4] ?? 0) | ((p[5] ?? 0) << 8) });
        this.reportCount++;
      } else if ((f.flags & 0xc0) === 0x80 && this.expected && f.cmd === this.expected.cmd && f.idx === this.expected.idx) this.reply = f;
      this.wake?.();
    }
  }

  /** The port dropped. After the final report this is the expected reboot. */
  lost() {
    if (this.finished || this.reports.some(r => r.done && r.result === 0 && r.target === OTA_DEVICE_ID)) return;
    this.linkLost = true;
    this.fail(new OtaError(this.rebootSent
      ? '升级完成前串口断开。琴可能仍在刷写，请勿立即断电，等几分钟后重新连接确认。'
      : '串口断开，传输中断。琴尚未开始刷写，请重新连接后再试。'));
  }

  /** Allowed only while the file is still being sent. */
  cancel(): boolean {
    if (this.eotSent || this.finished) return false;
    this.fail(new OtaError('已取消传输，琴尚未开始刷写。', '', true));
    return true;
  }

  private fail(error: OtaError) {
    this.failure ??= error;
    this.wake?.();
  }

  private check() { if (this.failure) throw this.failure; }

  private emit(patch: Partial<OtaProgress>) {
    this.state = { ...this.state, ...patch };
    this.onProgress(this.state);
  }

  /** Resolves with the first value `check` yields, or null after `ms` without any `activity` change. */
  private until<T>(check: () => T | null, ms: number, activity: () => number = () => 0): Promise<T | null> {
    return new Promise((resolve, reject) => {
      let timer: ReturnType<typeof setTimeout>;
      let seen = activity();
      const finish = () => { clearTimeout(timer); this.wake = null; };
      const arm = () => { timer = setTimeout(() => { finish(); resolve(null); }, ms); };
      const poll = () => {
        if (this.failure) { finish(); reject(this.failure); return; }
        let value: T | null;
        try { value = check(); } catch (error) { finish(); reject(error); return; }
        if (value !== null) { finish(); resolve(value); return; }
        if (activity() !== seen) { seen = activity(); clearTimeout(timer); arm(); }
      };
      this.wake = poll;
      arm();
      poll();
    });
  }

  private frame(cmd: number, idx: number, payload: Uint8Array, flags: number) {
    return encodeFrame({ source: OTA_HOST_ID, target: OTA_DEVICE_ID, flags, op: OTA_OP, cmd, idx, payload });
  }

  private next() { const idx = this.idx; this.idx = (idx + 1) & 255; return idx; }

  private async send(bytes: Uint8Array) {
    try { await this.write(bytes); }
    catch (error) { this.fail(new OtaError('串口写入失败', ` (${error instanceof Error ? error.message : String(error)})`)); }
    this.check();
  }

  /** One request, resent with the same sequence number on silence or a checksum NACK. */
  private async request(cmd: number, payload: Uint8Array, timeout: number, ackOnly = true): Promise<Uint8Array> {
    const idx = this.next();
    const bytes = this.frame(cmd, idx, payload, 0x40);
    for (let attempt = 0; ; attempt++) {
      this.check();
      this.expected = { cmd, idx };
      this.reply = null;
      await this.send(bytes);
      const reply = await this.until(() => this.reply, timeout);
      const last = attempt >= this.timing.retries;
      if (!reply) {
        if (last) throw new OtaError('琴没有应答，升级已停止', ` (CMD 0x0F/0x${cmd.toString(16).padStart(2, '0')})`);
        continue;
      }
      if (!ackOnly) return reply.payload;
      const code = (reply.payload[0] ?? 0xff) & 0x7f;
      if (reply.payload.length >= 1 && code === 0) return reply.payload;
      if (code !== 1 || last) throw new OtaError('琴拒绝了升级指令', ` (${ackMessage(reply.payload)})`);
      await new Promise(r => setTimeout(r, this.timing.retryGap));
    }
  }

  async run(pkg: FirmwarePackage): Promise<void> {
    let started = false;
    try {
      this.emit({ stage: 'prepare' });
      const cap = await this.request(OTA_CMD.capability, new Uint8Array(0), this.timing.ack, false);
      if (cap.length < 6) throw new OtaError('读取琴的升级能力失败');
      const view = new DataView(cap.buffer, cap.byteOffset, cap.byteLength);
      if (pkg.data.length > view.getUint32(0, true)) throw new OtaError('固件包超过琴可接收的大小');
      const chunk = Math.min(view.getUint16(4, true), OTA_MAX_CHUNK);
      if (chunk < 128) throw new OtaError('读取琴的升级能力失败');
      const packets = Math.ceil(pkg.data.length / chunk);

      started = true;
      await this.request(OTA_CMD.start, otaStartPayload(pkg.data.length), this.timing.start);
      const ready = await this.until(() => this.ready, this.timing.ready);
      if (!ready) throw new OtaError('琴一直没有准备好接收固件');
      await this.send(encodeFrame({ source: OTA_HOST_ID, target: ready.source, flags: 0x80, op: OTA_OP, cmd: OTA_CMD.ready, idx: ready.idx, payload: new Uint8Array(0) }));

      this.emit({ stage: 'transfer', packets });
      for (let packet = 0; packet < packets; packet++) {
        await this.request(OTA_CMD.data, otaDataPayload(pkg.data, chunk, packet), this.timing.ack);
        this.emit({ packet: packet + 1 });
      }

      this.check();
      this.emit({ stage: 'verify' });
      this.eotSent = true;
      await this.request(OTA_CMD.eot, otaEotPayload(pkg.crc), this.timing.eot);

      // No ACK for REBOOT; from here the guitar flashes on its own and reports progress.
      this.rebootSent = true;
      await this.send(this.frame(OTA_CMD.reboot, this.next(), new Uint8Array(0), 0x00));
      this.emit({ stage: 'unpack' });
      await this.watchReports();
      this.finished = true;
      this.emit({ stage: 'done', percent: 100 });
    } catch (error) {
      // Tell the guitar to discard a partial file; never after it has started flashing.
      if (started && !this.rebootSent && !this.linkLost) {
        await this.write(this.frame(OTA_CMD.abort, this.next(), new Uint8Array(0), 0x00)).catch(() => {});
      }
      throw error;
    }
  }

  private async watchReports() {
    let read = 0;
    const done = await this.until<true>(() => {
      for (; read < this.reports.length; read++) {
        const r = this.reports[read];
        if (!r) continue;
        if (r.done && r.result !== 0) throw new OtaError('琴端报告升级失败', ` (ID 0x${r.target.toString(16).padStart(2, '0')}, err ${r.code})`);
        this.emit({ stage: 'install', percent: Math.min(100, r.percent) });
        if (r.done && r.target === OTA_DEVICE_ID) return true;
      }
      return null;
    }, this.timing.silence, () => this.reportCount);
    if (!done) throw new OtaError('180 秒内没有收到琴的升级进度。琴可能仍在刷写，请勿立即断电，等几分钟后重新连接确认。');
  }
}
