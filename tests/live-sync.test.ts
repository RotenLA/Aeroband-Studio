import {test,expect} from 'bun:test';
import {notificationPatch,acknowledgedPatch} from '../src/lib/protocol/notifications';
import {ProtocolClient} from '../src/lib/protocol/client';
import {encodeFrame,FrameDecoder,type Frame} from '../src/lib/protocol/frame';
import {PEDAL_CMD,actionReadout} from '../src/lib/pedal';
const event=(op:number,cmd:number,payload:number[]):Frame=>({source:2,target:11,flags:0,op,cmd,idx:9,payload:new Uint8Array(payload)});
test('legacy BPM105 and APP_SYNC BPM300 both update the tempo display',()=>{
 expect(notificationPatch(event(3,0x92,[105]))).toEqual({bpm:105});
 const p=notificationPatch(event(17,17,[44,1]));expect(p).toEqual({bpm:300});
 expect(actionReadout({type:'tapTempo'},{capo:0,mode:0,drum:false,dual:false,slot:1},false,p?.bpm ?? 0)).toBe('300 BPM');
});
test('hardware transpose -2 decodes signed byte',()=>expect(notificationPatch(event(3,0x95,[254]))).toEqual({capo:-2}));
test('hardware mode and acknowledged pedal mode drive the same field',()=>{
 expect(notificationPatch(event(3,0x9E,[2]))).toEqual({musicMode:2});
 expect(acknowledgedPatch(PEDAL_CMD.playMode(1))).toEqual({musicMode:1});
});
test('both independent and style-pack drum switches update runtime with their type',()=>{
 expect(notificationPatch(event(18,5,[0,1,1]))).toEqual({drum:true,drumType:1});
 expect(notificationPatch(event(18,5,[0,1,0]))).toEqual({drum:false,drumType:1});
 expect(notificationPatch(event(18,5,[0,0,1]))).toEqual({drum:true,drumType:0});
});
test('tone event slot7 updates runtime without substituting a timbre name',()=>expect(notificationPatch(event(3,0xEC,[7,1,2,3,4]))).toEqual({toneSlot:7}));
test('ACKed pedal writes merge capo BPM drum and tone slot; GET is never applied',()=>{
 expect(acknowledgedPatch(PEDAL_CMD.capo(-3))).toEqual({capo:-3});
 expect(acknowledgedPatch(PEDAL_CMD.bpm(96))).toEqual({bpm:96});
 expect(acknowledgedPatch(PEDAL_CMD.drum(true))).toEqual({drum:true});
 expect(acknowledgedPatch(PEDAL_CMD.timbreSlot(8))).toEqual({toneSlot:8});
 expect(acknowledgedPatch({cmd:0x11,payload:new Uint8Array([0]),read:true})).toBeNull();
});
test('malformed events and one-byte ACKs cannot masquerade as drum or tone states',()=>{
 expect(notificationPatch(event(18,5,[0]))).toBeNull();
 expect(notificationPatch(event(3,0xEC,[0]))).toBeNull();
 expect(notificationPatch(event(3,0x95,[0,13]))).toBeNull();
});
test('hardware reports decode whatever flags they carry and with an inst_id prefix',()=>{
 expect(notificationPatch(event(3,0x95,[0,255]))).toEqual({capo:-1});
 expect(notificationPatch(event(3,0x95,[0xFD,0xFF]))).toEqual({capo:-3});
 expect(notificationPatch(event(17,0x13,[5]))).toEqual({capo:5});
 expect(notificationPatch(event(3,0x9E,[0,1]))).toEqual({musicMode:1});
 expect(notificationPatch(event(3,0xEC,[9]))).toEqual({toneSlot:9});
 expect(notificationPatch(event(3,0x91,[96]))).toBeNull();
 const client=new ProtocolClient(async()=>{},()=>{});const got:Frame[]=[];client.onNotify=f=>got.push(f);
 for(const flags of [0x00,0x40,0x80,0xC0]) client.receive(encodeFrame({...event(3,0x92,[120]),flags}));
 expect(got.map(f=>notificationPatch(f))).toEqual([{bpm:120},{bpm:120},{bpm:120},{bpm:120}]);
});
test('REQ_ACK drum event is acknowledged without stealing or releasing pending BPM GET',async()=>{
 const sent:Frame[]=[];const decoder=new FrameDecoder();const client=new ProtocolClient(async b=>{sent.push(...decoder.push(b));},()=>{});
 const got:Frame[]=[];client.onNotify=f=>got.push(f);
 const result=client.request({cmd:0x91,read:true,payload:new Uint8Array()});await Promise.resolve();await Promise.resolve();
 const request=sent[0];if(!request)throw new Error('GET was not sent');
 client.receive(encodeFrame({...event(18,5,[0,1,1]),flags:64}));
 expect(sent[1]).toEqual({...event(18,5,[0]),source:11,target:2,flags:128});
 expect(got).toHaveLength(1);
 client.receive(encodeFrame({...event(3,0x91,[105]),idx:request.idx,flags:128}));
 expect(Array.from(await result)).toEqual([105]);
 client.receive(encodeFrame({...event(3,0x91,[96]),flags:192}));expect(got).toHaveLength(2);expect(sent).toHaveLength(2);expect(notificationPatch(got[1]!)).toBeNull();
});
