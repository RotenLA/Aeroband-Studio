import { encodeFrame, FrameDecoder, hex, type Frame } from './frame';
import { type Command, OP_MUSIC, MCU_ID, APP_ID, SERIAL_HOST_ID, LEGACY_SERIAL_HOST_ID, ackMessage } from './xmos';
export class ProtocolClient {
  private idx = 0;
  private closed = false;
  private tail: Promise<unknown> = Promise.resolve();
  private pending: {op:number;cmd:number;idx:number;resolve:(f:Frame)=>void;reject:(e:Error)=>void} | null = null;
  private decoder: FrameDecoder;
  /** Device-initiated frames (not replies), e.g. BPM/Capo/tone change reports. */
  onNotify: ((f:Frame)=>void) | null = null;
  constructor(private write:(bytes:Uint8Array)=>Promise<void>, private log:(dir:'tx'|'rx'|'err',text:string)=>void, private timeout=3000) {
    this.decoder = new FrameDecoder(m => log('err',m));
  }
  receive(chunk: Uint8Array) {
    for (const f of this.decoder.push(chunk)) {
      this.log('rx',hex(encodeFrame(f)));
      const p = this.pending;
      const isReply = (f.flags & 0x80) !== 0;
      // Only the exact awaited reply (OP/CMD/sequence, host destination) is consumed.
      if (p && (f.flags & 0xC0) === 0x80 && f.op === p.op && (f.target === SERIAL_HOST_ID || f.target === APP_ID || f.target === LEGACY_SERIAL_HOST_ID) && f.idx === p.idx && f.cmd === p.cmd) { p.resolve(f); continue; }
      // Every other device frame is offered as a report whatever its flags; notificationPatch decides by OP/CMD.
      this.onNotify?.(f);
      // Device requests with REQ_ACK need a response, without consuming the pending GET; never ACK a reply.
      if (!isReply && (f.flags & 0x40) !== 0) {
        const ack = encodeFrame({...f, source:f.target, target:f.source, flags:0x80, payload:new Uint8Array([0])});
        this.log('tx',hex(ack)); void this.write(ack).catch(e => this.log('err',String(e)));
      }
    }
  }
  /** Resolves once every queued request has been answered or has failed. */
  idle(): Promise<void> { return this.tail.then(() => {}); }
  close() { this.closed = true; this.pending?.reject(new Error('串口已断开')); }
  request(command:Command):Promise<Uint8Array> {
    const task = this.tail.then(async () => {
      if(this.closed) throw new Error("串口已断开");
      const idx = this.idx; this.idx = (idx + 1) & 255;
      const op = command.op ?? OP_MUSIC;
      const bytes = encodeFrame({source:command.source ?? SERIAL_HOST_ID,target:command.target ?? MCU_ID,flags:command.flags ?? 64,op,cmd:command.cmd,idx,payload:command.payload});
      const response = await new Promise<Frame>((resolve,reject) => {
        const timer = setTimeout(() => reject(new Error('设备应答超时，未自动重发')),this.timeout);
        this.pending = {op,cmd:command.cmd,idx,resolve:f=>{clearTimeout(timer);resolve(f);},reject:e=>{clearTimeout(timer);reject(e);}};
        this.log('tx',hex(bytes)); this.write(bytes).catch(e => this.pending?.reject(e));
      }).finally(() => { this.pending = null; });
      if (!command.read && (response.payload.length !== 1 || ((response.payload[0] ?? 0) & 0x7f) !== 0)) throw new Error(`${ackMessage(response.payload)} [${[op, command.cmd].map(b => b.toString(16).toUpperCase().padStart(2, '0')).join('/')}]`);
      return response.payload;
    });
    this.tail = task.catch(() => {}); return task;
  }
}
