import {test,expect} from 'bun:test';
import {parseSlotRead,parseXmosParamRead,parseXmosEnable,parsePresetName} from '../src/lib/protocol/xmos';
test('trimmed real 0x23 reply decodes Reverb slot 0',()=>{
 const r=parseSlotRead(0,0,[0x00,0x14,0x52,0x18,0x80,0x00,0xFF,0x04,0x00,0x60,0x80]);
 expect(r.algo).toBe(20);expect(r.values.slice(0,9)).toEqual([0x52,0x18,0x80,0,0xFF,4,0,0x60,0x80]);expect(r.values).toHaveLength(20);
});
test('bare ACK is not a slot',()=>{expect(()=>parseSlotRead(0,0,[0])).toThrow();});
test('XMOS direct read echoes tile+slot',()=>{
 expect(parseXmosParamRead(0,2,[0,2,5,1,2])?.algo).toBe(5);expect(parseXmosParamRead(0,2,[0,1,5])).toBeNull();
 expect(parseXmosEnable(0,2,[0,2,0])).toBe(false);expect(parseXmosEnable(0,2,[0])).toBeNull();
});
test('preset name decodes UTF-8 and ignores ACK',()=>{
 expect(parsePresetName([0,...new TextEncoder().encode('指弹木吉他'),0,0])).toBe('指弹木吉他');expect(parsePresetName([0])).toBeNull();
});
