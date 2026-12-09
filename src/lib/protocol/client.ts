import { encodeFrame, FrameDecoder, hex, type Frame } from './frame';
import { type Command } from './xmos';
export class ProtocolClient {
  private idx = 0;
  private closed = false;
  private tail: Promise<unknown> = Promise.resolve();
  private pending: {cmd:number;idx:number;resolve:(f:Frame)=>void;reject:(e:Error)=>void} | null = null;
  private decoder: FrameDecoder;
  constructor(private write:(bytes:Uint8Array)=>Promise<void>, private log:(dir:'tx'|'rx'|'err',text:string)=>void, private timeout=1500) {
    this.decoder = new FrameDecoder(m => log('err',m));
  }
  receive(chunk: Uint8Array) {
    for (const f of this.decoder.push(chunk)) {
      this.log('rx',hex(encodeFrame(f)));
      const p = this.pending;
      if (p && f.flags === 128 && f.op === 4 && f.source === 10 && f.target === 1 && f.idx === p.idx && f.cmd === p.cmd) p.resolve(f);
    }
  }
  close() { this.closed = true; this.pending?.reject(new Error('串口已断开')); }
  request(command:Command):Promise<Uint8Array> {
    const task = this.tail.then(async () => {
      if(this.closed) throw new Error("串口已断开");
      const idx = this.idx; this.idx = (idx + 1) & 255;
      const bytes = encodeFrame({source:1,target:10,flags:64,op:4,cmd:command.cmd,idx,payload:command.payload});
      const response = await new Promise<Frame>((resolve,reject) => {
        const timer = setTimeout(() => reject(new Error('设备应答超时，未自动重发')),this.timeout);
        this.pending = {cmd:command.cmd,idx,resolve:f=>{clearTimeout(timer);resolve(f);},reject:e=>{clearTimeout(timer);reject(e);}};
        this.log('tx',hex(bytes)); this.write(bytes).catch(e => this.pending?.reject(e));
      }).finally(() => { this.pending = null; });
      if (!command.read && (response.payload.length !== 1 || response.payload[0] !== 0)) throw new Error('设备拒绝指令 ACK=' + hex(response.payload));
      return response.payload;
    });
    this.tail = task.catch(() => {}); return task;
  }
}
