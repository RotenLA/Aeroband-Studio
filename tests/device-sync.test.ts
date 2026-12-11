import {test,expect} from 'bun:test';
import {reconcileDevice,parseAccField,parseAccParams,type EditorSyncState} from '../src/lib/deviceSync';
import {parseSlotRead,parseGainRead,ackMessage,type DeviceSnapshot} from '../src/lib/protocol/xmos';
import {EFFECT_PAGES} from '../src/config/effects';
const current=():EditorSyncState=>({order:[],active:{},params:{},bypassed:{0:true},bus:[false,false,false]});
const snap=(slots:DeviceSnapshot['tiles'][number]['slots']):DeviceSnapshot=>({tiles:[{tile:0,algos:slots.map(s=>s.algo),slots}],gains:{},mutes:{}});
test('real Reverb slot0 bytes decode and display even when another slot is unread',()=>{
 const values=[82,24,128,0,255,4,0,96,128,...Array<number>(11).fill(0)];
 const parsed=parseSlotRead(0,0,[0,20,...values]);
 const {state,warnings}=reconcileDevice(snap([{slot:0,...parsed,enabled:true},{slot:1,algo:0,values:[],enabled:false,unread:true}]),current());
 expect(state.order).toEqual([7]);expect(state.active[7]).toBe('reverb_t1');expect(state.params['reverb_t1']).toEqual(values.slice(0,9));expect(state.bypassed[0]).toBe(false);expect(warnings).toHaveLength(1);
});
test('unknown slot does not abort known FX or erase empty middle slot',()=>{
 const {state,warnings}=reconcileDevice(snap([{slot:0,algo:20,values:Array<number>(20).fill(0),enabled:true},{slot:1,algo:0,values:[],enabled:false},{slot:2,algo:250,values:[],enabled:true}]),current());
 expect(state.order[0]).toBe(7);expect(state.order[1]).toBeUndefined();expect(warnings).toHaveLength(1);
});
test('wire values convert scaled Gain and Volume once on readback',()=>{
 const page=EFFECT_PAGES.find(p=>p.id==='vox_ac30');if(!page) throw new Error('page');
 const values=page.knobs.map(k=>k.name==='Gain'?32:k.name==='MasterVolume'?64:0);
 const {state}=reconcileDevice(snap([{slot:0,algo:5,values,enabled:true}]),current());
 expect(state.params['vox_ac30']?.[page.knobs.findIndex(k=>k.name==='Gain')]).toBe(128);
});
test('ACC reads independent algo and ON/OFF with inst+slot',()=>{
 expect(parseAccField(1,[0,1,20])).toBe(20);expect(parseAccField(1,[0,1,0],1)).toBe(0);
 expect(parseAccField(1,[0,2,20])).toBeNull();expect(parseAccParams(1,[0,1,5,6])).toEqual([5,6]);
});
test('ACK05 is busy and ACK09 is not ready, response marker is masked',()=>{
 expect(ackMessage(new Uint8Array([5]))).toContain('ERR_DEVICE_BUSY');expect(ackMessage(new Uint8Array([9]))).toContain('ERR_NOT_READY');expect(ackMessage(new Uint8Array([0x85]))).toContain('ERR_DEVICE_BUSY');
});

test('ACC gain uses inst+slot+id+value while legacy gain remains compatible',()=>{expect(parseGainRead(13,[0,0,13,100])).toBe(100);expect(parseGainRead(13,[0,13,100])).toBe(100);expect(parseGainRead(13,[0,1,13,100])).toBeNull();});
