import { test, expect } from 'bun:test';
import { GET_CATALOG, buildDebugGet } from '../src/lib/protocol/getDebug';
import { ProtocolClient } from '../src/lib/protocol/client';
import { FrameDecoder, encodeFrame } from '../src/lib/protocol/frame';
import { ResourceSessionTransport } from '../src/lib/protocol/resource-session';

test('manual catalog includes tap MIDI GET and excludes internal XMOS and unsolicited WiFi reports', () => {
  expect(GET_CATALOG.find(i=>i.id==='12-41')?.name).toBe('CMD_TP_GET_ZONE_MIDI_ENABLE');
  expect(GET_CATALOG.some(i=>i.op===4)).toBe(false);
  expect(GET_CATALOG.some(i=>i.id==='09-09')).toBe(false);
  expect(new Set(GET_CATALOG.map(i=>i.id)).size).toBe(GET_CATALOG.length);
});
test('manual GET encodes the chosen zone and Flags without SET commands', () => {
  const item=GET_CATALOG.find(i=>i.id==='12-45');
  if(!item) throw new Error('missing query');
  const cmd=buildDebugGet(item,'00 02',64);
  expect(cmd.op).toBe(0x12);expect(cmd.cmd).toBe(0x45);
  expect(Array.from(cmd.payload)).toEqual([0,2]);expect(cmd.flags).toBe(64);expect(cmd.read).toBe(true);
  expect(buildDebugGet(item,'00 01',0).flags).toBe(0);
  expect(()=>buildDebugGet(item,'0001',0)).toThrow();
});
test('one click sends exactly one GET, accepts raw response and never starts resource session', async () => {
  const item=GET_CATALOG.find(i=>i.id==='01-01');if(!item) throw new Error('missing query');
  const frames: {op:number;cmd:number;flags:number}[]=[];
  let client:ProtocolClient;
  client=new ProtocolClient(async bytes=>{
    const frame=new FrameDecoder().push(bytes)[0];if(!frame)throw new Error('bad frame');
    frames.push(frame);
    client.receive(encodeFrame({...frame,source:2,target:0x0B,flags:0x80,payload:new Uint8Array([1,2,7,0])}));
  },()=>{},20);
  const transport=new ResourceSessionTransport(client);
  expect(Array.from(await transport.request(buildDebugGet(item,'',0)))).toEqual([1,2,7,0]);
  expect(frames.map(f=>[f.op,f.cmd,f.flags])).toEqual([[1,1,0]]);
});
test('silent manual GET times out once with no retry', async()=>{
  const item=GET_CATALOG.find(i=>i.id==='03-AA');if(!item)throw new Error('missing query');
  let writes=0;const client=new ProtocolClient(async()=>{writes++;},()=>{},10);
  await expect(new ResourceSessionTransport(client).request(buildDebugGet(item,'00 00',64))).rejects.toThrow('超时');
  expect(writes).toBe(1);
});
test('destructive data-track read is marked for explicit confirmation',()=>{
  expect(GET_CATALOG.find(i=>i.id==='11-81')?.destructive).toBe(true);
});
