import {test,expect} from 'bun:test';
import {FrameDecoder,encodeFrame,type Frame} from '../src/lib/protocol/frame';
import {ProtocolClient} from '../src/lib/protocol/client';
import {notificationPatch} from '../src/lib/protocol/notifications';
const fromHex=(s:string)=>new Uint8Array(s.split(' ').map(b=>parseInt(b,16)));
test('captured BPM, transpose and mode burst decode fragmented and concatenated',()=>{
 const bytes=fromHex('5A 5A 70 02 01 00 03 92 0F 02 00 58 54 00 5A 5A 83 02 01 00 03 95 1B 01 00 F3 FF 5A 5A 89 02 01 00 03 9E ED 01 00 07 01 5A 5A F8 02 01 00 03 98 EE 01 00 07 01 5A 5A 5D 02 01 00 03 9B EF 01 00 00 00');
 const got:unknown[]=[];const errors:string[]=[];
 const client=new ProtocolClient(async()=>{},(dir,text)=>{if(dir==='err')errors.push(text)});client.onNotify=f=>got.push(notificationPatch(f));
 for(let i=0;i<bytes.length;i+=7)client.receive(bytes.subarray(i,i+7));
 expect(errors).toEqual([]);expect(got).toEqual([{bpm:84},{capo:-1},{musicMode:1},{leftMode:1},{rightMode:0}]);
});
export const capturedTone=fromHex('5A 5A BF 02 01 00 03 EC DA 45 00 EB 0C 2C 00 00 00 E5 B0 A4 E5 85 8B E9 87 8C E9 87 8C 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 55 6B 75 6C 65 6C 65 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00');
test('captured 69-byte tone retains both fixed-size names and opaque configuration ID',()=>{
 const decoder=new FrameDecoder(e=>{throw Error(e)});const frames=decoder.push(capturedTone);expect(frames).toHaveLength(1);
 expect(notificationPatch(frames[0]!)).toEqual({toneSlot:12,toneCfgId:'2C000000',toneNameZh:'尤克里里',toneNameEn:'Ukulele'});
});
test('chord modes only accept unsolicited validated inst+mode, never delayed GET replies',()=>{
 for(const cmd of [0x82,0x83])for(const mode of [0,1]) {
  const f:Frame={source:2,target:1,flags:0,op:3,cmd,idx:9,payload:new Uint8Array([0,mode])};
  expect(notificationPatch(f)).toEqual({chordMode:mode});
  expect(notificationPatch({...f,flags:0x80})).toBeNull();
  expect(notificationPatch({...f,payload:new Uint8Array([0,2])})).toBeNull();
 }
});
test('mode report never depends on undocumented SET fallback',()=>{
 const f:Frame={source:2,target:1,flags:0,op:3,cmd:0x9C,idx:9,payload:new Uint8Array([1])};
 expect(notificationPatch(f)).toBeNull();expect(new FrameDecoder().push(encodeFrame({...f,cmd:0x9E}))).toHaveLength(1);
});
