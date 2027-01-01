import { describe, expect, it } from 'vitest';
import { ADVANCED_CURVE_PRESETS, buildPacket, defaultParams, curveXs, CURVE_PRESETS, matchAdvancedPreset } from '../src/lib/ag2Curve';
import { applyAdvancedCurvePreset } from '../src/lib/curveEditing';
import { tapMidiEnable, mpeMode, midiOutputChannel, tapZoneMode } from '../src/lib/protocol/guitarControls';

describe('AG2 string curve packet', () => {
  it('defaults match the reference tool: 130 bytes, P01~P03 = 0,50,0 and each string 0,32,64,96,127,0', () => {
    const b = buildPacket(defaultParams());
    expect(b.length).toBe(130);
    expect(Array.from(b.slice(0, 2))).toEqual([0, 100]);
    expect(Array.from(b.slice(102))).toEqual(new Array(28).fill(0));
    const v = Array.from({ length: 50 }, (_, i) => b[2 + i * 2]! | (b[3 + i * 2]! << 8));
    expect(v.slice(0, 9)).toEqual([0, 50, 0, 0, 32, 64, 96, 127, 0]);
    expect(v.slice(39)).toEqual(new Array(11).fill(0));
  });
  it('rejects a start point above 31 and Xmax outside 50~180', () => {
    const p = defaultParams(); p.strings[0]!.x1 = 32; expect(() => buildPacket(p)).toThrow();
    const q = defaultParams(); q.strings[2]!.xmax = 181; expect(() => buildPacket(q)).toThrow();
  });
  it('last point sits at Xmax', () => { expect(curveXs({ x1: 0, y: [1, 2, 3], xmax: 180, custom: true }).at(-1)).toBe(180); });
  it('only simple presets remain in CURVE_PRESETS and advanced has exactly beginner/fingerstyle/pick', () => {
    expect(CURVE_PRESETS.map(p => p.id)).toEqual(['line', 'soft', 'hard']);
    expect(ADVANCED_CURVE_PRESETS.map(p => p.id)).toEqual(['beginner', 'fingerstyle', 'pick']);
  });
  it('advanced presets write distinct per-string curves that serialize cleanly', () => {
    const b = applyAdvancedCurvePreset(defaultParams(), 'beginner');
    expect(b.strings[0]).toEqual({ x1: 3, y: [50, 88, 114], xmax: 130, custom: true });
    expect(b.strings[5]).toEqual({ x1: 4, y: [46, 84, 111], xmax: 138, custom: true });
    expect(matchAdvancedPreset(b.strings)?.id).toBe('beginner');
    expect(buildPacket(b).length).toBe(130);

    const f = applyAdvancedCurvePreset(defaultParams(), 'fingerstyle');
    expect(f.strings[0]).toEqual({ x1: 2, y: [42, 78, 107], xmax: 144, custom: true });
    expect(f.strings[5]).toEqual({ x1: 2, y: [34, 66, 98], xmax: 158, custom: true });
    expect(matchAdvancedPreset(f.strings)?.id).toBe('fingerstyle');
    expect(buildPacket(f).length).toBe(130);

    const p = applyAdvancedCurvePreset(defaultParams(), 'pick');
    expect(p.strings[0]).toEqual({ x1: 2, y: [29, 63, 99], xmax: 156, custom: true });
    expect(p.strings[5]).toEqual({ x1: 2, y: [24, 56, 94], xmax: 165, custom: true });
    expect(matchAdvancedPreset(p.strings)?.id).toBe('pick');
    expect(buildPacket(p).length).toBe(130);

    const modified = { ...p, strings: p.strings.map((c, i) => i === 0 ? { ...c, xmax: 150 } : c) };
    expect(matchAdvancedPreset(modified.strings)).toBeUndefined();
  });
});

describe('guitar settings frames', () => {
  it('inverted enable bytes: tap MIDI and MPE send 0 for on', () => {
    expect(Array.from(tapMidiEnable(1, true).payload)).toEqual([0, 1, 0]);
    expect(Array.from(mpeMode(false).payload)).toEqual([0, 1]);
  });
  it('MIDI channel 0 = per string, 17 refused; zone 3 refused', () => {
    expect(Array.from(midiOutputChannel(0).payload)).toEqual([0, 0]);
    expect(() => midiOutputChannel(17)).toThrow();
    expect(() => tapZoneMode(3, 1)).toThrow();
  });
});
