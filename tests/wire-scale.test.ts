import { describe, expect, it } from 'bun:test';
import { cmdSetAlgoParams, fromWireValues, toWireValues, XMOS_ALGO } from '../src/config/effects';

describe('UI 0..255 → firmware real ranges', () => {
  it('amp Gain maps to 0..64 (127 → 32) and Level to 0..127', () => {
    // JCM800: Gain, Bass, Mid, Treble, Level, Presence, ON/OFF
    expect(toWireValues(0, XMOS_ALGO.JCM800, [127, 128, 128, 128, 255, 128, 0])).toEqual([32, 128, 128, 128, 127, 128, 0]);
  });
  it('amp MasterVolume and Volume map to 0..127', () => {
    expect(toWireValues(0, XMOS_ALGO.VOX_AC30, [255, 0, 0, 0, 255, 0])[4]).toBe(127);
    expect(toWireValues(0, XMOS_ALGO.MESA_BOOGIE, [0, 0, 0, 0, 0, 255, 0])[5]).toBe(127);
  });
  it('cab Volume maps to 0..127', () => {
    expect(toWireValues(0, XMOS_ALGO.MESA412, [0, 255])).toEqual([0, 127]);
  });
  it('dist Gain/Distortion → 0..64, Level/Volume → 0..127, others untouched', () => {
    expect(toWireValues(0, XMOS_ALGO.TS808, [255, 200, 255, 0])).toEqual([64, 200, 127, 0]);
    expect(toWireValues(0, XMOS_ALGO.VINTAGE_PROCO_RAT, [255, 90, 255, 0])).toEqual([64, 90, 127, 0]);
  });
  it('other effects are sent unchanged', () => {
    expect(toWireValues(0, XMOS_ALGO.DELAY, [255, 128, 3])).toEqual([255, 128, 3]);
  });
  it('command carries real values and readback restores UI values', () => {
    expect(cmdSetAlgoParams(0, 1, XMOS_ALGO.TS808, [127, 128, 255, 0])).toBe('cmd_xmos_set_algo_params 0 1 10 32 128 127 0');
    expect(fromWireValues(0, XMOS_ALGO.TS808, [64, 128, 127, 0])).toEqual([255, 128, 255, 0]);
  });
});

describe('preset import keeps old full-scale files safe', () => {
  it('a value inside the real range is a firmware value and scales up', () => {
    expect(fromWireValues(0, XMOS_ALGO.TS808, [32, 128, 64, 0])).toEqual([128, 128, 129, 0]);
  });
  it('a value above the real range is an old 0..255 value and is kept, not pinned to 255', () => {
    expect(fromWireValues(0, XMOS_ALGO.TS808, [128, 128, 200, 0])).toEqual([128, 128, 200, 0]);
    expect(toWireValues(0, XMOS_ALGO.TS808, fromWireValues(0, XMOS_ALGO.TS808, [128, 128, 200, 0]))).toEqual([32, 128, 100, 0]);
  });
  it('export then import round-trips UI values', () => {
    const ui = [200, 90, 180, 0];
    const back = fromWireValues(0, XMOS_ALGO.TS808, toWireValues(0, XMOS_ALGO.TS808, ui));
    back.forEach((v, i) => expect(Math.abs(v - (ui[i] ?? 0))).toBeLessThanOrEqual(2));
  });
});
