export function crc8(data: Uint8Array): number {
  let c = 0;
  for (const b of data) {
    c ^= b;
    for (let i = 0; i < 8; i++) c = ((c << 1) ^ ((c & 128) ? 7 : 0)) & 255;
  }
  return c;
}
export const hex = (data: Uint8Array) => Array.from(data, b => b.toString(16).padStart(2, '0').toUpperCase()).join(' ');
export type Frame = { source: number; target: number; flags: number; op: number; cmd: number; idx: number; payload: Uint8Array };
export function encodeFrame(f: Frame): Uint8Array {
  // u16 length field; firmware upgrade packets may exceed the 4 KB the receiver accepts from the device.
  if (f.payload.length > 0xffff) throw new Error('载荷过长');
  const out = new Uint8Array(12 + f.payload.length);
  out.set([90,90,0,f.source,f.target,f.flags,f.op,f.cmd,f.idx,f.payload.length & 255,f.payload.length >> 8,crc8(f.payload)]);
  out[2] = crc8(out.subarray(3,12)); out.set(f.payload,12); return out;
}
export class FrameDecoder {
  private buffer = new Uint8Array(0);
  constructor(private error: (message: string) => void = () => {}) {}
  push(chunk: Uint8Array): Frame[] {
    const merged = new Uint8Array(this.buffer.length + chunk.length);
    merged.set(this.buffer); merged.set(chunk,this.buffer.length); this.buffer = merged;
    const frames: Frame[] = [];
    while (this.buffer.length >= 2) {
      const b = this.buffer;
      if (b[0] !== 90 || b[1] !== 90) { this.buffer = b.slice(1); continue; }
      if (b.length < 12) break;
      if (crc8(b.subarray(3,12)) !== b[2]) { this.error('帧头CRC错误'); this.buffer = b.slice(1); continue; }
      const size = (b[9] ?? 0) + ((b[10] ?? 0) << 8);
      if (size > 4096) { this.error('载荷长度非法'); this.buffer = b.slice(1); continue; }
      if (b.length < 12 + size) break;
      const payload = b.slice(12,12 + size); this.buffer = b.slice(12 + size);
      if (crc8(payload) !== b[11]) { this.error('载荷CRC错误'); continue; }
      frames.push({source:b[3] ?? 0,target:b[4] ?? 0,flags:b[5] ?? 0,op:b[6] ?? 0,cmd:b[7] ?? 0,idx:b[8] ?? 0,payload});
    }
    return frames;
  }
}
