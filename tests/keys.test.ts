import { describe, expect, test } from 'bun:test';
import { keysCandidatePitches, mapKeysPitch, samePitchAction, KEYS_LOWEST } from '@/lib/bassMapping';
import { DEFAULT_EXPRESSION, EXPRESSION_GROUPS, EXPRESSION_CHANNELS } from '@/lib/midiExpression';
import { DrumEngine, DRUM_DISCS } from '@/lib/drumEngine';
import keys from '@/data/keysTracks.json';
const C = { letter: 0, acc: 0, attr: 0 } as never;
const G7 = { letter: 4, acc: 0, attr: 0 } as never;
describe('keys rules', () => {
  test('mixer: keys strip above bass, CH8, initial 100', () => {
    expect(EXPRESSION_GROUPS).toEqual(['performance', 'keys', 'bass', 'drums']);
    expect(EXPRESSION_CHANNELS.keys).toEqual([8]);
    expect(DEFAULT_EXPRESSION).toEqual({ performance: 127, keys: 100, bass: 127, drums: 90 });
  });
  test('45..72 uses 70/30, above 72 uses 50/50', () => {
    const scale = [0, 2, 4, 5, 7, 9, 11];
    expect(keysCandidatePitches(C, scale, false, 60, .65)).not.toEqual(scale);
    expect(keysCandidatePitches(C, scale, false, 60, .75)).toEqual(scale);
    expect(keysCandidatePitches(C, scale, false, 76, .45)).not.toEqual(scale);
    expect(keysCandidatePitches(C, scale, false, 76, .55)).toEqual(scale);
    expect(keysCandidatePitches(C, scale, true, 76, .99)).not.toEqual(scale);
  });
  test('notes below 45 after mapping are not sent', () => {
    expect(KEYS_LOWEST).toBe(45);
    expect(mapKeysPitch(40, C, [0, 4, 7], () => 0)).toBeNull();
    expect(mapKeysPitch(60, G7, [7, 11, 2, 5], () => 0)).toBe(55);
  });
  test('same pitch: under a 32nd drop, otherwise cut then send', () => {
    expect(samePitchAction(undefined, 1)).toBe('send');
    expect(samePitchAction(1, 1.1)).toBe('drop');
    expect(samePitchAction(1, 1.125)).toBe('cut');
  });
  test('every disc has CH8 keys with PG65/66 from explicit MIDI tempo', () => {
    const t = keys as unknown as { channel: number; program: number }[][];
    expect(t.flat().length).toBe(195);
    for (const k of t.flat()) { expect(k.channel).toBe(8); expect([65, 66]).toContain(k.program); }
    expect(DRUM_DISCS[0]?.[0]?.tracks?.some(x => x.channel === 8)).toBe(true);
  });
  test('stop sends Note Off, CC64 and CC123 on CH8, never CC120', () => {
    const e = new DrumEngine(); const sent: number[][] = [];
    e.setOutput(d => sent.push(d)); e.setBass(true); e.toggleSelected(); e.halt();
    const ch8 = sent.filter(m => (m[0] ?? 0) === 0xB8);
    expect(ch8.some(m => m[1] === 64 && m[2] === 0)).toBe(true);
    expect(ch8.some(m => m[1] === 123)).toBe(true);
    expect(ch8.some(m => m[1] === 127 && m[2] === 0)).toBe(true);
    expect(sent.some(m => (m[0] ?? 0) >> 4 === 0xB && m[1] === 120)).toBe(false);
    expect(sent.some(m => m[0] === 0xC8 && (m[1] === 65 || m[1] === 66))).toBe(true);
  });
});
import { spyOn } from 'bun:test';
test('keys play original CC64 pedal and transpose last', () => {
  const run = (t: number) => {
    let now = 1000; const clock = spyOn(performance, 'now').mockImplementation(() => now);
    const e = new DrumEngine(), sent: number[][] = [];
    try { e.setOutput(d => sent.push(d)); e.setBass(true); e.setTempoLocked(true); e.setBpm(120); e.setTranspose(t); e.select(0, 0); e.pedal(2);
      for (let i = 0; i < 200; i++) { now += 50; e.setBpm(120); } } finally { e.halt(); clock.mockRestore(); }
    return sent;
  };
  const a = run(0), b = run(2);
  const on = (s: number[][]) => s.filter(d => d[0] === 0x98 && (d[2] ?? 0) > 0).map(d => d[1]!);
  expect(on(a).length).toBeGreaterThan(10);
  expect(on(b)).toEqual(on(a).map(n => n + 2));
  const pedalDisc = (keys as unknown as { sections: { verse: { pedal: number[][] } } }[][])[0]![0]!.sections.verse.pedal.some(p => (p[1] ?? 0) > 0);
  if (pedalDisc) expect(a.some(d => d[0] === 0xB8 && d[1] === 64 && (d[2] ?? 0) > 0)).toBe(true);
});
test('OUTRO second bar: keys play the section first-chord root, softer than bass', () => {
  let now = 1000; const clock = spyOn(performance, 'now').mockImplementation(() => now);
  const e = new DrumEngine(), sent: number[][] = [];
  try { e.setOutput(d => sent.push(d)); e.setBass(true); e.setTempoLocked(true); e.setBpm(120); e.select(0, 0); e.pedal(2);
    for (let i = 0; i < 40; i++) { now += 50; e.setBpm(120); } e.stop(); sent.length = 0;
    for (let i = 0; i < 400; i++) { now += 50; e.setBpm(120); } } finally { e.halt(); clock.mockRestore(); }
  const bass = sent.filter(d => d[0] === 0x96 && (d[2] ?? 0) > 0).pop(), keyOn = sent.filter(d => d[0] === 0x98 && (d[2] ?? 0) > 0).pop();
  expect(bass?.[2]).toBe(85); expect(keyOn?.[2]).toBe(75);
  expect((keyOn![1]! - bass![1]!) % 12).toBe(0);
});
