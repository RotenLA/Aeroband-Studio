import {test,expect} from 'bun:test';
import {startUsbProbe} from '../src/lib/protocol/usbProbe';
import {ProtocolClient} from '../src/lib/protocol/client';
import {ResourceSessionTransport} from '../src/lib/protocol/resource-session';
import {FrameDecoder,encodeFrame,type Frame} from '../src/lib/protocol/frame';
import {slotWrite} from '../src/lib/protocol/xmos';

test('captured probe uses source 1, target 6 and empty OP05 CMD09 request',async()=>{
  let sent:Frame|undefined,client:ProtocolClient;
  client=new ProtocolClient(async bytes=>{
    sent=new FrameDecoder().push(bytes)[0];if(!sent) throw new Error('frame');
    client.receive(encodeFrame({...sent,source:6,target:1,flags:128,payload:new Uint8Array([0])}));
  },()=>{},50);
  const transport=new ResourceSessionTransport(client);
  expect(Array.from(await transport.requestIfIdle({source:1,target:6,op:5,cmd:9,read:true,payload:new Uint8Array()}) ?? [])).toEqual([0]);
  expect([sent?.source,sent?.target,sent?.flags,sent?.op,sent?.cmd,sent?.payload.length]).toEqual([1,6,64,5,9,0]);
});

test('probe skips queued edits rather than interleaving a resource session',async()=>{
  const frames:Frame[]=[];let client:ProtocolClient;
  client=new ProtocolClient(async bytes=>{const f=new FrameDecoder().push(bytes)[0];if(!f)throw new Error('frame');frames.push(f);client.receive(encodeFrame({...f,source:2,target:11,flags:128,payload:new Uint8Array([0])}));},()=>{},50);
  const transport=new ResourceSessionTransport(client,()=>{},{afterStart:0,between:0,beforeEnd2:0,cooldown:0,retry:0});
  const edit=transport.batch([slotWrite(0,0,1,[80])]);
  expect(await transport.requestIfIdle({op:5,cmd:9,payload:new Uint8Array()})).toBeNull();
  await edit;
  expect(frames.map(f=>[f.op,f.cmd])).toEqual([[18,32],[3,34],[18,32],[18,32]]);
});

test('slow probes never accumulate and cleanup suppresses late results',async()=>{
  let calls=0,resolve:((b:Uint8Array)=>void)|undefined;const logs:string[]=[];
  const stop=startUsbProbe(()=>{calls++;return new Promise<Uint8Array>(r=>{resolve=r;});},()=>true,s=>logs.push(s),5);
  await new Promise(r=>setTimeout(r,30));expect(calls).toBe(1);
  stop();resolve?.(new Uint8Array([0]));
  await new Promise(r=>setTimeout(r,15));expect(calls).toBe(1);expect(logs).toEqual([]);
});

test('inactive connection sends no probe',async()=>{
  let calls=0;const stop=startUsbProbe(async()=>{calls++;return new Uint8Array([0]);},()=>false,()=>{},5);
  await new Promise(r=>setTimeout(r,20));stop();expect(calls).toBe(0);
});