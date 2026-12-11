import { describe, expect, it } from 'vitest';
import { buildPacket, defaultParams, curveXs, CURVE_PRESETS } from '../src/lib/ag2Curve';
import { tapMidiEnable, mpeMode, midiOutputChannel, tapZoneMode } from '../src/lib/protocol/guitarControls';

describe('AG2 string curve packet', () => {
  it('defaults match the reference tool: 108 bytes, P01~P03 = 10,80,0 and each string 0,32,64,96,127,0', () => {
    const b = buildPacket(defaultParams());
    expect(b.length).toBe(108);
    expect(Array.from(b.slice(0, 4))).toEqual([0x52, 0x41, 0x50, 0x52]);
    expect(Array.from(b.slice(104))).toEqual([0x52, 0x50, 0x41, 0x52]);
    const v = Array.from({ length: 50 }, (_, i) => b[4 + i * 2]! | (b[5 + i * 2]! << 8));
    expect(v.slice(0, 9)).toEqual([10, 80, 0, 0, 32, 64, 96, 127, 0]);
    expect(v.slice(39)).toEqual(new Array(11).fill(0));
  });
  it('rejects a start point above 31 and Xmax outside 20~180', () => {
    const p = defaultParams(); p.strings[0]!.x1 = 32; expect(() => buildPacket(p)).toThrow();
    const q = defaultParams(); q.strings[2]!.xmax = 181; expect(() => buildPacket(q)).toThrow();
  });
  it('last point sits at Xmax', () => { expect(curveXs({ x1: 0, y: [1, 2, 3], xmax: 180, custom: true }).at(-1)).toBe(180); });
  it('fixed-velocity preset is gone', () => { expect(CURVE_PRESETS.map(p => p.id)).not.toContain('fix'); });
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
