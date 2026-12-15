import { expect, spyOn, test } from 'bun:test';
import { DrumTransport, barBeats, ENTRY_LEAD, type DiscSection, type DrumDisc, type SectionKey } from '../src/lib/drumPlayback';
import { bassPhrasing, BASS_RELEASE_GAP } from '../src/lib/bassRelease';
import { DrumEngine, discAt } from '../src/lib/drumEngine';
import drums from '../src/data/drumDiscs.json';

const keys: SectionKey[] = ['introA', 'introB', 'verse', 'chorus', 'bridge', 'fill', 'outro'];
function grid(): DrumDisc {
  const bar = barBeats([4, 4]);
  const sections = Object.fromEntries(keys.map((k, i) => { const beats = k === 'outro' ? 2 * bar : k === 'fill' || k.startsWith('intro') ? bar : 4 * bar; return [k, { beats, notes: Array.from({ length: beats }, (_, n) => [n * 480, 60 + i, 90]) }]; })) as DrumDisc['sections'];
  return { name: 'grid', bpm: 120, ts: [4, 4], sections };
}

test('a note held into an unrelated note is released just before it; a gesture keeps its overlap', () => {
  const sec: DiscSection = { beats: 4, notes: [[0, 36, 90, 600, 36, 0], [480, 48, 90, 150, 52, 600], [600, 52, 90, 400, 52, 600], [1440, 40, 90, 480, 40, 1440]] };
  const p = bassPhrasing(sec);
  expect(p.gesture).toEqual([false, true, true, false]);
  expect(p.duration).toEqual([480 - BASS_RELEASE_GAP, 150, 400, 480 - BASS_RELEASE_GAP]);
  expect(sec.notes[0]?.[3]).toBe(600);
});
test('the last note of a loop is released before the first note of the next pass', () => {
  const p = bassPhrasing({ beats: 4, notes: [[0, 45, 90, 480, 45, 0], [960, 45, 90, 2000, 45, 960]] });
  expect(p.duration).toEqual([480, 960 - BASS_RELEASE_GAP]);
});
test('notes too close for the gap are halved rather than removed', () => {
  expect(bassPhrasing({ beats: 4, notes: [[0, 45, 90, 480, 45, 0], [12, 47, 90, 100, 47, 12]] }).duration[0]).toBe(6);
});
test('a splice entering on a beat plays the hit the drummer placed just ahead of it', () => {
  const d = grid(); d.sections.fill.notes = [[0, 38, 90], [960 - 5, 36, 100], [960, 42, 80], [1440, 38, 90]];
  const t = new DrumTransport(d, false, 'verse'); t.render(1.2); t.section_('chorus', 1.2);
  expect(t.render(2.01).filter(e => e.beat >= 2).map(e => [e.beat, e.note])).toEqual([[2, 36], [2, 42]]);
});
test('grace notes further ahead than the lead stay out, and the previous segment is never doubled', () => {
  const d = grid(); d.sections.fill.notes = [[960 - ENTRY_LEAD - 1, 38, 30], [960 - 5, 36, 100], [960, 42, 80]];
  d.sections.verse.notes = [[0, 62, 90], [480, 62, 90], [960 - 3, 36, 96]];
  const t = new DrumTransport(d, false, 'verse'); t.render(1.2); t.section_('chorus', 1.2);
  expect(t.render(2.01).map(e => [e.beat, e.note])).toEqual([[(960 - 3) / 480, 36], [2, 42]]);
});
test('every delivered section still starts on its first tick', () => {
  for (const g of (drums as unknown as { styles: { discs: DrumDisc[] }[] }).styles) for (const d of g.discs) for (const k of keys) expect(d.sections[k].notes[0]?.[0]).toBe(0);
});
function withBass(notes: DiscSection['notes'], run: (sent: number[][], advance: (beats: number) => void) => void) {
  let now = 1000; const clock = spyOn(performance, 'now').mockImplementation(() => now);
  const track = discAt(0, 0)!.tracks!.find(t => t.channel !== 9)!, original = track.sections.verse;
  const e = new DrumEngine(), sent: number[][] = [];
  try {
    track.sections.verse = { beats: 16, notes };
    e.setOutput(d => sent.push(d)); e.select(0, 0); e.setBass(true); e.setTempoLocked(true); e.setBpm(120); e.pedal(2);
    run(sent, beats => { now += beats * 500; e.setBpm(120); });
  } finally { e.halt(); track.sections.verse = original; clock.mockRestore(); }
}
const bass = (sent: number[][]) => sent.filter(d => d[0] === 0x96 || d[0] === 0x86).map(d => d[0] === 0x96 ? 'on' : 'off');
test('an unrelated bass note releases what is still held before it sounds', () => {
  withBass([[0, 45, 90, 900, 45, 0], [0, 52, 90, 900, 52, 0]], sent => { expect(bass(sent)).toEqual(['on', 'off', 'on']); });
});
test('slide/legato members still overlap', () => {
  withBass([[0, 45, 90, 400, 47, 240], [240, 47, 90, 400, 47, 240]], (sent, advance) => { advance(.55); expect(bass(sent)).toEqual(['on', 'on']); });
});
