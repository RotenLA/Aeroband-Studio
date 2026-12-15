import { expect, test, spyOn } from 'bun:test';
import { bassCandidatePitches, bassDecision, keyAllowedPitches, mapBassPitch } from '../src/lib/bassMapping';
import { DrumEngine, DRUM_DISCS } from '../src/lib/drumEngine';
const c = { letter: 0, acc: 0, attr: 4 }, scale = [0, 2, 4, 5, 7, 9, 11], tones = [0, 4, 7, 11];
test('ordinary candidate sets split at 70 percent; scale branch retains the original whole set', () => {
  const sets = Array.from({ length: 100 }, (_, i) => bassCandidatePitches(c, scale, false, false, i / 100));
  expect(sets.filter(s => s.length === 4)).toHaveLength(70);
  expect(sets.filter(s => s.length === 7)).toHaveLength(30);
  expect(bassCandidatePitches(c, scale, false, false, .7)).toEqual(scale);
});
test('strong beats lock chord tones regardless of the 30 percent roll', () => {
  expect(bassCandidatePitches(c, scale, true, false, .99)).toEqual(tones);
});
test('every gesture member uses one chord-tone set regardless of its random roll', () => {
  for (const roll of [0, .699, .7, .99]) {
    const allowed = bassCandidatePitches(c, scale, false, true, roll);
    expect(allowed).toEqual(tones);
    for (const n of [43, 44, 45]) expect(tones).toContain(mapBassPitch(n, 45, c, allowed, { gesture: true }) % 12);
  }
});
test('scale branch preserves E7 same-degree replacement and out-of-key fallback', () => {
  for (const chord of [{ letter: 2, acc: 0, attr: 6 }, { letter: 1, acc: -1, attr: 0 }]) {
    const allowed = keyAllowedPitches(chord, 0);
    expect(bassCandidatePitches(chord, allowed, false, false, .99)).toEqual(allowed);
  }
});
test('event hashes remain deterministic without calling the global RNG', () => {
  const random = spyOn(Math, 'random').mockImplementation(() => { throw Error('unexpected RNG'); });
  try {
    const values = Array.from({ length: 1000 }, (_, i) => bassDecision(`verse:${i}:48`));
    expect(values).toEqual(Array.from({ length: 1000 }, (_, i) => bassDecision(`verse:${i}:48`)));
    expect(new Set(values).size).toBe(1000);
    expect(values.filter(v => v < .7).length).toBeGreaterThan(650);
    expect(values.filter(v => v < .7).length).toBeLessThan(750);
  } finally { random.mockRestore(); }
});
test('engine repeats a full musical cycle identically and releases original transposed long notes', () => {
  let now = 1000; const clock = spyOn(performance, 'now').mockImplementation(() => now);
  const d = DRUM_DISCS[0]![0]!, bass = d.tracks![1]!, original = bass.sections.verse;
  const e = new DrumEngine(), sent: number[][] = [];
  try {
    bass.sections.verse = { beats: 16, notes: [[0, 47, 80, 720], [240, 47, 81, 120], [480, 48, 82, 120], [720, 50, 83, 120]] };
    e.setOutput(d => sent.push(d)); e.setBass(true); e.setTempoLocked(true); e.setBpm(120);
    e.setChordTrack(Array.from({ length: 8 }, () => [c]), [4, 4]); e.pedal(2);
    for (let beat = .25; beat <= 34; beat += .25) { now = 1000 + beat * 500; e.setBpm(120); }
    const notes = sent.filter(d => d[0] === 0x96);
    expect(notes.slice(0, 4)).toEqual(notes.slice(8, 12));
    expect(tones).toContain(notes[0]![1]! % 12);
    e.halt(); sent.length = 0; e.setTranspose(2); e.pedal(2);
    const sounding = sent.find(d => d[0] === 0x96)![1]!;
    sent.length = 0; e.setTranspose(-1);
    expect(sent).toContainEqual([0x86, sounding, 0]);
  } finally { e.halt(); bass.sections.verse = original; clock.mockRestore(); }
});