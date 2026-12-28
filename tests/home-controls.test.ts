import { describe, expect, it } from 'vitest';
import { midiClockMode, tapZoneMode, tapZoneSound, TAP_MODE_ORDER, midiLocalControl, pitchBendRange, tapVelocityMax } from '../src/lib/protocol/guitarControls';
import { applyCurvePreset, dragCurvePoint, patchStrings } from '../src/lib/curveEditing';
import { buildPacket, curveXs, defaultParams } from '../src/lib/ag2Curve';

describe('home firmware rules', () => {
  it('melody is presented before drum but keeps firmware ID 3', () => {
    expect(TAP_MODE_ORDER).toEqual([0, 1, 3, 2, 4]);
    expect(Array.from(tapZoneMode(2, 3).payload)).toEqual([0, 2, 3]);
  });
  it('plate sounds accept firmware IDs 0..9, not guitar timbre IDs', () => {
    expect(Array.from(tapZoneSound(0, 9).payload)).toEqual([0, 0, 9]);
    expect(() => tapZoneSound(0, 10)).toThrow();
  });
  it('shared maximum velocity sends 0xAD then the caller refreshes', () => {
    expect(tapVelocityMax(127).cmd).toBe(0xAD);
    expect(Array.from(tapVelocityMax(127).payload)).toEqual([0, 127]);
  });
  it('Clock modes 0/1/2/3 use OP12 CMD38 like Fader Chord Sound Lab', () => {
    for (const mode of [0, 1, 2, 3]) {
      const cmd = midiClockMode(mode);
      expect(cmd.op).toBe(0x12); expect(cmd.cmd).toBe(0x38);
      expect(Array.from(cmd.payload)).toEqual([0, mode]);
    }
    expect(() => midiClockMode(4)).toThrow();
  });
  it('local control remains independent of MPE and bend accepts 12/24', () => {
    expect(Array.from(midiLocalControl(false).payload)).toEqual([0, 0]);
    expect(Array.from(pitchBendRange(24).payload)).toEqual([0, 1]);
  });
  it('sensitivity minimum is serialized as P02 one without changing noise mask P03', () => {
    const b = buildPacket({ ...defaultParams(), pluck: 1 });
    expect(Array.from(b.slice(4, 8))).toEqual([1, 0, 0, 0]);
  });
});
describe('curve edits', () => {
  it('ALL preset writes all six strings in custom mode', () => {
    const p = applyCurvePreset(defaultParams(), 'all', 'soft');
    expect(p.strings).toHaveLength(6);
    for (const c of p.strings) { expect(c.y).toEqual([56, 92, 114]); expect(c.custom).toBe(true); }
  });
  it('single-string preset leaves five strings unchanged', () => {
    const p = applyCurvePreset(defaultParams(), 2, 'hard');
    expect(p.strings[2]?.y).toEqual([14, 36, 72]);
    expect(p.strings[1]?.y).toEqual([32, 64, 96]);
    expect(p.strings[3]?.custom).toBe(false);
  });
  it('fifth point changes Xmax and scales all x positions while endpoint stays 127', () => {
    const p = defaultParams(); const c = p.strings[0]; if (!c) throw new Error('missing string');
    const next = patchStrings(p, 0, dragCurvePoint(c, 4, 180, 12));
    const changed = next.strings[0]; if (!changed) throw new Error('missing string');
    expect(curveXs(changed)).toEqual([0, 45, 91, 136, 180]);
    expect(changed.y).toEqual([32, 64, 96]);
    const b = buildPacket(next); expect(Array.from(b.slice(16, 18))).toEqual([180, 0]);
  });
  it('sensor range clamps at 50 and 180', () => {
    const c = defaultParams().strings[0]; if (!c) throw new Error('missing string');
    expect(dragCurvePoint(c, 4, 0, 0).xmax).toBe(50);
    expect(dragCurvePoint(c, 4, 200, 0).xmax).toBe(180);
  });
});