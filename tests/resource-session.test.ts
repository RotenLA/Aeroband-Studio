import { test, expect } from 'bun:test';
import { ProtocolClient } from '../src/lib/protocol/client';
import { FrameDecoder, encodeFrame, type Frame } from '../src/lib/protocol/frame';
import { ResourceSessionTransport } from '../src/lib/protocol/resource-session';
import { resourceSession, RESOURCE_SESSION_GET, RES_ACTION, slotWrite, slotRead, refresh } from '../src/lib/protocol/xmos';

function simulatedDevice(ack: (frame: Frame) => number = () => 0) {
  const frames: Frame[] = [];
  const errors: Error[] = [];
  let client: ProtocolClient;
  client = new ProtocolClient(async bytes => {
    const frame = new FrameDecoder().push(bytes)[0];
    if (!frame) throw new Error('invalid test frame');
    frames.push(frame);
    client.receive(encodeFrame({...frame,source:2,target:0x0B,flags:0x80,payload:new Uint8Array([ack(frame)])}));
  }, () => {}, 50);
  return {frames,errors,transport:new ResourceSessionTransport(client,error=>errors.push(error))};
}

test('0x12/0x20 session uses inst_id/action/USE/nonzero ID; query is 0x21', () => {
  const start = resourceSession(RES_ACTION.START,7);
  expect(start.op).toBe(0x12); expect(start.cmd).toBe(0x20);
  expect(Array.from(start.payload)).toEqual([0,1,0,7]);
  expect(RESOURCE_SESSION_GET.op).toBe(0x12); expect(RESOURCE_SESSION_GET.cmd).toBe(0x21);
  expect(()=>resourceSession(1,0)).toThrow(); expect(()=>resourceSession(1,256)).toThrow();
});

test('each Tile 0 batch is one USE transaction START → 0x22… → END1 → END2, same ID; ID rotates', async () => {
  const {transport,frames} = simulatedDevice();
  await Promise.all([transport.batch([slotWrite(0,4,10,[120,208,128,0]),slotWrite(0,0,1,[80])]),transport.request(slotWrite(0,1,2,[1]))]);
  await transport.close();
  expect(frames.map(f=>[f.op,f.cmd])).toEqual([[0x12,0x20],[3,0x22],[3,0x22],[0x12,0x20],[0x12,0x20],[0x12,0x20],[3,0x22],[0x12,0x20],[0x12,0x20]]);
  expect(frames.filter(f=>f.op===0x12).map(f=>Array.from(f.payload))).toEqual([[0,1,0,1],[0,3,0,1],[0,0,0,1],[0,1,0,2],[0,3,0,2],[0,0,0,2]]);
  expect(frames[1]?.payload.length).toBe(22);
  expect(Array.from(frames[1]?.payload.slice(0,9) ?? [])).toEqual([4,10,120,208,128,0,0,0,0]);
});

test('Tile 1 retains 0x70 tilex=1 and does not require a resource START', async () => {
  const {transport,frames} = simulatedDevice();
  await transport.batch([slotWrite(1,2,20,[1]),refresh(1)]);
  await transport.close();
  expect(frames.map(f=>[f.op,f.cmd])).toEqual([[3,0x70],[3,0x7C]]);
  expect(Array.from(frames[0]?.payload.slice(0,3) ?? [])).toEqual([0,1,2]);
});

test('readback on connect never sends START (guitar screen must not show loading)', async () => {
  const {transport,frames} = simulatedDevice();
  await transport.request(slotRead(0,3));
  await transport.close();
  expect(frames.map(f=>[f.op,f.cmd])).toEqual([[3,0x23]]);
});

test('rejected START blocks slot writes, without retry or END', async () => {
  const {transport,frames} = simulatedDevice(f=>f.op===0x12 ? 9 : 0);
  await expect(transport.batch([slotWrite(0,0,1,[80])])).rejects.toThrow('ACK=09');
  expect(frames.map(f=>[f.op,f.cmd])).toEqual([[0x12,0x20]]);
});

test('rejected 0x22 still sends END2 cleanup; no KEEPALIVE ever', async () => {
  const {transport,frames} = simulatedDevice(f=>f.cmd===0x22 ? 9 : 0);
  await expect(transport.request(slotWrite(0,0,1,[80]))).rejects.toThrow('ACK=09');
  await new Promise(r=>setTimeout(r,50));
  expect(frames.filter(f=>f.op===0x12).map(f=>f.payload[1])).toEqual([1,0]);
});

test('failed END1 still attempts END2', async () => {
  const {transport,frames} = simulatedDevice(f=>f.op===0x12 && f.payload[1]===3 ? 9 : 0);
  await expect(transport.request(slotWrite(0,0,1,[80]))).rejects.toThrow('ACK=09');
  expect(Array.from(frames.at(-1)?.payload ?? [])).toEqual([0,0,0,1]);
});

test('closed transport rejects writes', async () => {
  const {transport} = simulatedDevice();
  transport.abort();
  await expect(transport.request(slotWrite(0,0,1,[]))).rejects.toThrow('断开');
});

test('ProtocolClient matches OP as well as idx/cmd; ignores same CMD from wrong OP', async () => {
  let client: ProtocolClient;
  client = new ProtocolClient(async bytes=>{
    const frame = new FrameDecoder().push(bytes)[0];
    if (!frame) return;
    client.receive(encodeFrame({...frame,op:3,source:2,target:0x0B,flags:0x80,payload:new Uint8Array([9])}));
    client.receive(encodeFrame({...frame,op:0x12,source:2,target:0x0B,flags:0x80,payload:new Uint8Array([0])}));
  },()=>{},50);
  expect(Array.from(await client.request(resourceSession(1,1)))).toEqual([0]);
});
test('a one-off ACK 09 on 0x22 is retried once and the transaction still commits', async () => {
  let rejected = false;
  const {transport,frames,errors} = simulatedDevice(f => f.cmd===0x22 && !rejected ? (rejected=true, 9) : 0);
  await transport.batch([slotWrite(0,0,10,[1])]);
  expect(frames.map(f=>[f.op,f.cmd])).toEqual([[0x12,0x20],[3,0x22],[3,0x22],[0x12,0x20],[0x12,0x20]]);
  expect(errors.length).toBe(0);
});
