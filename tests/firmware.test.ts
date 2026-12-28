import { test, expect } from 'bun:test';
import { crc32, parseFirmwarePackage } from '../src/lib/firmwarePackage';
import { OtaSession, OTA_TIMING, otaStartPayload, otaEotPayload, type OtaProgress } from '../src/lib/protocol/ota';
import { encodeFrame, FrameDecoder, type Frame } from '../src/lib/protocol/frame';

const bytes = (text: string) => Uint8Array.from(text.trim().split(/\s+/), v => parseInt(v, 16));
const text = (data: Uint8Array) => Array.from(data, v => v.toString(16).padStart(2, '0').toUpperCase()).join(' ');

/** Two-part package in the real layout: 20-byte header, 48-byte entries, data. */
function makePackage(sizes = [5000, 1500]) {
  const table = sizes.length * 48;
  const out = new Uint8Array(20 + table + sizes.reduce((a, b) => a + b, 0));
  const view = new DataView(out.buffer);
  out.set(new TextEncoder().encode('PKGF'));
  view.setUint16(4, 1, true); view.setUint16(6, sizes.length, true); view.setUint32(8, table, true); view.setUint32(12, out.length, true);
  let offset = 20 + table;
  sizes.forEach((size, i) => {
    const data = Uint8Array.from({ length: size }, (_, n) => (n * 7 + i) & 255);
    out.set(data, offset);
    const at = 20 + i * 48;
    out.set(new TextEncoder().encode(`part-${i}`), at);
    view.setUint32(at + 32, i + 2, true); view.setUint32(at + 36, offset, true); view.setUint32(at + 40, size, true); view.setUint32(at + 44, crc32(data), true);
    offset += size;
  });
  return out;
}

const fast = { ack: 30, start: 30, ready: 60, eot: 30, silence: 60, retries: 3, retryGap: 1 };
type Script = { nack?: (f: Frame, nth: number) => number | null; reports?: number[][]; onData?: () => void };

/** Behaves as the captured guitar did: READY overtakes the START ACK, 3056-byte packets, reports after reboot. */
function device(script: Script = {}) {
  const sent: Frame[] = [];
  const progress: OtaProgress[] = [];
  const decoder = new FrameDecoder();
  let session!: OtaSession;
  const reply = (cmd: number, idx: number, payload: number[], flags = 0x80) =>
    session.receive(encodeFrame({ source: 2, target: 7, flags, op: 0x0f, cmd, idx, payload: Uint8Array.from(payload) }));
  const seen = new Map<string, number>();
  // The fake decodes host frames itself because the app's receiver caps payloads at 4 KB.
  const write = async (raw: Uint8Array) => {
    for (const f of decoder.push(raw)) {
      sent.push(f);
      if (f.flags & 0x80) continue;
      const nth = (seen.get(`${f.cmd}:${f.idx}`) ?? 0) + 1;
      seen.set(`${f.cmd}:${f.idx}`, nth);
      setTimeout(() => {
        const nack = script.nack?.(f, nth);
        if (nack === -1) return; // lost reply
        if (nack !== null && nack !== undefined) { reply(f.cmd, f.idx, [nack]); return; }
        if (f.cmd === 0x00) reply(0, f.idx, [0xff, 0xff, 0xff, 0xff, 0xf0, 0x0b, 0x01, 0x00]);
        else if (f.cmd === 0x01) { reply(0x02, 0x18, [], 0x00); reply(f.cmd, f.idx, [0]); }
        else if (f.cmd === 0x03) { script.onData?.(); reply(f.cmd, f.idx, [0]); }
        else if (f.cmd === 0x04) reply(f.cmd, f.idx, [0]);
        else if (f.cmd === 0x06) (script.reports ?? [[2, 0, 0, 0, 0, 0], [2, 100, 0, 0, 0, 0], [2, 100, 1, 0, 0, 0]]).forEach(r => reply(0x09, 0, r, 0x00));
      }, 1);
    }
  };
  session = new OtaSession(write, p => progress.push(p), fast);
  return { session, sent, progress };
}

test('frames match the captured upgrade byte for byte', () => {
  const frame = (cmd: number, idx: number, payload: Uint8Array, flags = 0x40) => text(encodeFrame({ source: 7, target: 2, flags, op: 0x0f, cmd, idx, payload }));
  expect(frame(0x00, 0, new Uint8Array(0))).toBe('5A 5A 9B 07 02 40 0F 00 00 00 00 00');
  expect(frame(0x01, 1, otaStartPayload(13174794))).toBe('5A 5A 26 07 02 40 0F 01 01 24 00 B8 0A 08 C9 00 66 69 72 6D 77 61 72 65 2E 70 6B 67' + ' 00'.repeat(20));
  expect(frame(0x02, 0x18, new Uint8Array(0), 0x80)).toBe('5A 5A 47 07 02 80 0F 02 18 00 00 00');
  expect(frame(0x04, 0xda, otaEotPayload(0xcc1cca20))).toBe('5A 5A F5 07 02 40 0F 04 DA 04 00 05 20 CA 1C CC');
  expect(frame(0x06, 0xdb, new Uint8Array(0), 0x00)).toBe('5A 5A D2 07 02 00 0F 06 DB 00 00 00');
  expect(Array.from(bytes('5A 5A 0B 02 07 00 0F 09 71 06 00 67 02 64 01 00 00 00').slice(12))).toEqual([2, 100, 1, 0, 0, 0]);
});

test('package check accepts intact parts and refuses a damaged one', () => {
  const data = makePackage();
  const pkg = parseFirmwarePackage(data);
  expect(pkg.parts.map(p => [p.name, p.device, p.size])).toEqual([['part-0', 2, 5000], ['part-1', 3, 1500]]);
  expect(pkg.crc).toBe(crc32(data));
  const damaged = data.slice(); damaged[data.length - 1]! ^= 1;
  expect(() => parseFirmwarePackage(damaged)).toThrow('校验失败');
  expect(() => parseFirmwarePackage(data.slice(0, -1))).toThrow('不完整');
});

test('full run: numbered, zero-padded 3056-byte packets, CRC, reboot, success', async () => {
  const pkg = parseFirmwarePackage(makePackage());
  const d = device();
  await d.session.run(pkg);
  expect(d.sent.map(f => f.cmd)).toEqual([0, 1, 2, 3, 3, 3, 4, 6]);
  const data = d.sent.filter(f => f.cmd === 3);
  expect(data.map(f => f.idx)).toEqual([2, 3, 4]);
  expect(data.every(f => f.payload.length === 3060)).toBe(true);
  expect(Array.from(data[2]!.payload.slice(0, 4))).toEqual([2, 0, 0, 0]);
  expect(data[2]!.payload.slice(4 + pkg.data.length - 2 * 3056).every(v => v === 0)).toBe(true);
  expect(d.progress.at(-1)?.stage).toBe('done');
  // The reboot that follows the final report is not an error.
  d.session.lost();
});

test('silence limit is 180 s; a lost or checksum reply is resent with the same number', async () => {
  expect(OTA_TIMING.silence).toBe(180000);
  const d = device({ nack: (f, nth) => (f.cmd === 3 && f.idx === 2 && nth === 1 ? -1 : f.cmd === 3 && f.idx === 3 && nth === 1 ? 1 : null) });
  await d.session.run(parseFirmwarePackage(makePackage()));
  expect(d.sent.filter(f => f.cmd === 3).map(f => f.idx)).toEqual([2, 2, 3, 3, 4]);
});

test('a refused packet stops the run and tells the guitar to discard the file', async () => {
  const d = device({ nack: f => (f.cmd === 3 ? 6 : null) });
  await expect(d.session.run(parseFirmwarePackage(makePackage()))).rejects.toThrow('琴拒绝了升级指令');
  expect(d.sent.at(-1)?.cmd).toBe(5);
});

test('cancel works only while sending and never after flashing starts', async () => {
  const sending = device({ onData: () => { sending.session.cancel(); } });
  await expect(sending.session.run(parseFirmwarePackage(makePackage()))).rejects.toThrow('已取消');
  expect(sending.sent.at(-1)?.cmd).toBe(5);

  const flashing = device({ reports: [[2, 10, 0, 0, 0, 0]] });
  const run = flashing.session.run(parseFirmwarePackage(makePackage()));
  while (!flashing.session.flashing) await new Promise(r => setTimeout(r, 2));
  expect(flashing.session.cancel()).toBe(false);
  await expect(run).rejects.toThrow('没有收到琴的升级进度');
  expect(flashing.sent.some(f => f.cmd === 5)).toBe(false);
});

test('failed result and early disconnect are reported as failures', async () => {
  const failed = device({ reports: [[2, 40, 1, 1, 7, 0]] });
  await expect(failed.session.run(parseFirmwarePackage(makePackage()))).rejects.toThrow('升级失败');
  const dropped = device({ reports: [] });
  const run = dropped.session.run(parseFirmwarePackage(makePackage()));
  while (!dropped.session.flashing) await new Promise(r => setTimeout(r, 2));
  dropped.session.lost();
  await expect(run).rejects.toThrow('可能仍在刷写');
});
