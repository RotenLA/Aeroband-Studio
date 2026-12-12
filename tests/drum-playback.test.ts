import { expect, test } from 'bun:test';
import { DrumTransport, drumMessage, PPQ, type DrumDisc } from '../src/lib/drumPlayback';
import { DRUM_DISCS } from '../src/lib/drumEngine';
// One marker note per section on every beat so the playing section is visible from the output.
const marks = (beats: number, note: number) => Array.from({ length: beats }, (_, i) => [i * PPQ, note, 100] as [number, number, number]);
const disc: DrumDisc = { name: 't', bpm: 120, ts: [4, 4], sections: {
  introA: { beats: 4, notes: marks(4, 35) }, introB: { beats: 2, notes: marks(2, 35) }, verse: { beats: 16, notes: marks(16, 36) },
  chorus: { beats: 16, notes: marks(16, 38) }, fill: { beats: 4, notes: marks(4, 41) }, outro: { beats: 4, notes: marks(4, 49) } } };
const notesAt = (t: DrumTransport, to: number) => t.render(to).map(e => `${e.beat}:${e.note}`);
test('GM drum messages use channel 10', () => { expect(drumMessage(36, 100, true)).toEqual([0x99, 36, 100]); expect(drumMessage(36, 0, false)).toEqual([0x89, 36, 0]); });
test('selected play: INTRO A (4 beats) then MAIN loops', () => {
  const t = new DrumTransport(disc, false);
  expect(notesAt(t, 6)).toEqual(['0:35', '1:35', '2:35', '3:35', '4:36', '5:36']);
  t.render(36); expect(t.section).toBe('verse'); // 4 + 16 + 16 = 36: second verse pass
});
test('preview: three bars of MAIN then OUTRO, then stops', () => {
  const t = new DrumTransport(disc, true);
  const out = notesAt(t, 40);
  expect(out.filter(n => n.endsWith(':36')).length).toBe(12);
  expect(out.slice(12)).toEqual(['12:49', '13:49', '14:49', '15:49']);
  expect(t.done).toBe(true);
});
test('manual stop splices OUTRO on the next beat', () => {
  const t = new DrumTransport(disc, false); t.render(5.5); t.stop(5.2);
  expect(notesAt(t, 20)).toEqual(['6:49', '7:49', '8:49', '9:49']); expect(t.done).toBe(true);
});
test('MAIN pedal while in MAIN: FILL lands on the bar line, then back to MAIN', () => {
  const t = new DrumTransport(disc, false); t.render(5.5); t.section_('verse', 5.5);
  expect(notesAt(t, 9)).toEqual(['6:41', '7:41', '8:36']);
});
test('chorus pedal during INTRO waits for INTRO to finish', () => {
  const t = new DrumTransport(disc, false); t.render(1); t.section_('chorus', 1);
  expect(notesAt(t, 5).slice(-2)).toEqual(['3:35', '4:38']);
});
test('50 discs from Mega Pack GM, section lengths follow the bar plan', () => {
  expect(DRUM_DISCS.length).toBe(5);
  for (const style of DRUM_DISCS) { expect(style.length).toBe(10); for (const d of style) {
    const bar = d.ts[0] * 4 / d.ts[1], s = d.sections;
    expect([s.introA.beats, s.introB.beats, s.verse.beats, s.chorus.beats, s.fill.beats]).toEqual([bar, bar / 2, 4 * bar, 4 * bar, bar]);
    for (const k of Object.values(s)) for (const [, n] of k.notes) expect(n >= 35 && n <= 81).toBe(true);
  } }
});
import { actionReadout, defaultPedalConfig, normalizePedalConfig, validatePedalConfig } from '../src/lib/pedal';
test('drum pedal keeps its sub-option (on/off, verse, chorus)', () => {
  const c = defaultPedalConfig(); c.actions.D = [{ type: 'drumToggle', number: 2 }];
  const n = normalizePedalConfig(c); expect(n.actions.D).toEqual([{ type: 'drumToggle', number: 2 }]); expect(validatePedalConfig(n)).toBe(true);
  expect(actionReadout({ type: 'drumToggle', number: 1 }, { capo: 0, mode: 0, drum: false, dual: false, slot: 1 }, false, 120)).toBe('鼓机 主歌');
});
