import { describe, expect, it } from 'vitest';
import { defaultInputs, matchMidi, learnFrom, stepSlot, stepCapo, dualPedalOn, PEDAL_CMD } from '../src/lib/pedal';

describe('pedal mapping', () => {
  const inputs = defaultInputs();
  it('factory switches fire on CC value 0 (release)', () => {
    expect(matchMidi(inputs, [0xb0, 1, 127])).toEqual({ id: 'A', value: 127, trigger: false });
    expect(matchMidi(inputs, [0xb0, 1, 0])?.trigger).toBe(true);
  });
  it('expression pedal is CC9 and always passes its value', () => {
    expect(matchMidi(inputs, [0xb3, 9, 84])).toEqual({ id: 'EXP', value: 84, trigger: true });
  });
  it('a fixed channel ignores other channels', () => {
    const m = { ...inputs, A: { type: 'cc' as const, channel: 2, number: 1, release: true } };
    expect(matchMidi(m, [0xb0, 1, 0])).toBeNull();
    expect(matchMidi(m, [0xb1, 1, 0])?.id).toBe('A');
  });
  it('MIDI learn takes type, channel and number', () => {
    expect(learnFrom([0x92, 40, 100], inputs.A)).toEqual({ type: 'note', channel: 3, number: 40, release: true });
  });
  it('timbre slots wrap within 1~20 and capo clamps to ±12', () => {
    expect(stepSlot(20, 1)).toBe(1); expect(stepSlot(1, -1)).toBe(20);
    expect(stepCapo(12, 1)).toBe(12); expect(stepCapo(-12, -1)).toBe(-12);
  });
  it('dual pedal threshold: >10 on, <10 off, 10 keeps', () => {
    expect(dualPedalOn(false, 11)).toBe(true); expect(dualPedalOn(true, 9)).toBe(false); expect(dualPedalOn(true, 10)).toBe(true);
  });
  it('capo -1 is sent as signed byte 0xFF', () => {
    expect(Array.from(PEDAL_CMD.capo(-1).payload)).toEqual([0xff]);
  });
});

import { actionsText, tapBpm, loadPedalConfig } from '../src/lib/pedal';
describe('1.1.1 pedal', () => {
  it('taps 500 ms apart give 120 BPM; a gap over 2 s restarts', () => {
    expect(tapBpm([0, 500, 1000])).toBe(120);
    expect(tapBpm([0, 500])).toBeNull();
    expect(tapBpm([0, 1000, 2000])).toBe(60);
    expect(tapBpm([0, 1000, 2600])).toBeNull();
    expect(tapBpm([0, 100, 200])).toBe(300);
    expect(tapBpm([0, 1500, 3000])).toBe(40);
  });
  it('display joins non-empty actions', () => {
    expect(actionsText([{ type: 'fxBypass', number: 0 }, { type: 'none' }, { type: 'capoDown' }])).toBe('FX 0 | 向下移调');
    expect(actionsText([{ type: 'none' }])).toBe('无');
  });
  it('footswitch F stays tap tempo even if storage says otherwise', () => {
    expect(loadPedalConfig().actions.F[0]?.type).toBe('tapTempo');
  });
});

import { PEDAL_CMD as BPM_CMD, actionColor as ledColor } from '../src/lib/pedal';
it('BPM set is 0x90 with uint16 LE bpm; tap LED is white', () => {
  const c = BPM_CMD.bpm(120);
  expect(c.cmd).toBe(0x90);
  expect([...c.payload]).toEqual([120, 0]);
  expect([...BPM_CMD.bpm(260).payload]).toEqual([4, 1]);
  expect(ledColor('tapTempo')).toBe('#ffffff');
});
