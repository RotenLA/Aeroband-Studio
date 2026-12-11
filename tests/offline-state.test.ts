import { test, expect } from 'bun:test';
import { offlineState, DISCONNECT_MS } from '../src/lib/offlineState';
import { defaultScene } from '../src/lib/guitarScene';
import { ALL_PAGES } from '../src/components/EffectTab';
import { toneSlotRead, parseToneSlot } from '../src/lib/toneSlots';
test('disconnect uses 1500ms sweep before resetting runtime values',()=>expect(DISCONNECT_MS).toBe(1500));
test('offline effects return to the initial empty chain and slot selection',()=>{
 const state=offlineState();expect(state.order).toEqual([]);expect(state.bus).toEqual([false,false,false]);expect(state.bypassed).toEqual({});expect(state.timbre).toBe(null);expect(state.selected).toBe(0);
 for(const p of ALL_PAGES) expect(state.params[p.id]).toEqual(p.knobs.map(k=>k.initial));
});
test('offline pedal returns to 120 BPM and initial runtime readouts',()=>{
 expect(offlineState().bpm).toBe(120);expect(offlineState().pedal).toEqual({capo:0,mode:0,slot:1,drum:false,dual:false});
});
test('initial guitar scene has Line, 10ms delay and sensitivity80',()=>{
 const s=defaultScene();expect(s.advanced).toBe(false);expect(s.curve.midiDelay).toBe(10);expect(s.curve.pluck).toBe(80);expect(s.curve.strings.every(c=>c.y.join(',')==='32,64,96')).toBe(true);
});
test('20 tone slots use explicit UUID GET, not load-from-flash',()=>{
 expect(toneSlotRead(20)).toEqual({op:0x12,cmd:0x1c,payload:new Uint8Array([20]),read:true,flags:0x40});expect(()=>toneSlotRead(0)).toThrow();expect(()=>toneSlotRead(21)).toThrow();
});
test('tone slot UUID never treats ACK or another slot as its information',()=>{
 expect(parseToneSlot(3,[3,0x12,0x34,0xab,0xcd])).toEqual({slot:3,cfgId:'1234ABCD'});expect(parseToneSlot(3,[0])).toBe(null);expect(parseToneSlot(3,[2,0x12,0x34,0xab,0xcd])).toBe(null);
});
