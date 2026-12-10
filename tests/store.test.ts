import { describe, expect, it } from 'vitest';
import { presetNameEn, presetNameZh, saveToFlash, resourceSession, RES_ACTION, RES_SCENE } from '../src/lib/protocol/xmos';

describe('STORE to guitar frames (firmware log)', () => {
  it('Chinese name is 0x03/0xED, inst 0 + 32-byte UTF-8', () => {
    const c = presetNameZh('正弦波领奏');
    expect(c.cmd).toBe(0xED); expect(c.op).toBeUndefined(); expect(c.payload.length).toBe(33);
    expect(Array.from(c.payload.slice(0, 4))).toEqual([0x00, 0xE6, 0xAD, 0xA3]);
  });
  it('English name is 0x12/0x54', () => {
    const c = presetNameEn('Sine Lead');
    expect([c.op, c.cmd, c.payload.length]).toEqual([0x12, 0x54, 33]);
    expect(Array.from(c.payload.slice(1, 10))).toEqual([0x53,0x69,0x6E,0x65,0x20,0x4C,0x65,0x61,0x64]);
  });
  it('slot 16 saves preset_id 0x0F; slots outside 1~20 are refused', () => {
    expect(Array.from(saveToFlash(16).payload)).toEqual([0x10]);
    expect(() => saveToFlash(21)).toThrow();
  });
  it('IMPORT session START is 00 01 02 id', () => {
    expect(Array.from(resourceSession(RES_ACTION.START, 3, RES_SCENE.IMPORT).payload)).toEqual([0, 1, 2, 3]);
  });
});
