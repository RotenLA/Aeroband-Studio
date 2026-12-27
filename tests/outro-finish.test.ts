import { expect, test } from 'bun:test';
import data from '../src/data/drumDiscs.json';
import { createDraft, cellKey, METERS, stepsPerBar } from '../src/lib/creation';
import { finishGeneratedOutro, fitDrumRows, generateRhythm, rhythmMaterial } from '../src/lib/creationGenerate';
import { builtinCatalog } from '../src/lib/discLibrary';
import { drumRecords, eventsOf, rowLimitError } from '../src/lib/creationHardware';
import { stripAudition } from '../src/lib/creationAudition';
import { DEFAULT_CHORDS } from '../src/lib/chords';

const cymbals = [42, 46, 49, 52, 55, 57];
function checkFinish(notes: { tick: number; note: number }[], bar: number) {
  const tail = notes.filter(n => n.tick >= bar);
  expect(tail).toHaveLength(2);
  expect(tail.every(n => n.tick === bar)).toBe(true);
  expect(tail.some(n => n.note === 35 || n.note === 36)).toBe(true);
  expect(tail.filter(n => cymbals.includes(n.note))).toHaveLength(1);
}
test('all 85 raw vinyl discs have exactly one simultaneous kick/cymbal finish in bar two', () => {
  expect(data.styles.reduce((n, s) => n + s.discs.length, 0)).toBe(85);
  for (const s of data.styles) for (const d of s.discs) {
    const bar = d.ts[0]! * 4 / d.ts[1]! * 480;
    checkFinish(d.sections.outro.notes.map(n => ({ tick: n[0]!, note: n[1]! })), bar);
  }
});
test('all drum and beginner discs retain that finish in the editor, hardware records and MIDI audition', () => {
  for (const doc of builtinCatalog()) {
    const d = doc.draft, bar = stepsPerBar(d.meter) * 120;
    const events = eventsOf(d, 'rhythm', 'outro').filter(e => e.voice === 'drum');
    checkFinish(events, bar);
    const records = drumRecords(d), marker = records.find(r => r.type === 2 && r.param === 0x0e)!;
    checkFinish(records.filter(r => r.type === 0 && r.usage === 0x13 && r.start >= marker.start).map(r => ({ tick: r.start - marker.start, note: r.param })), bar);
    checkFinish(stripAudition(d, 'rhythm', 'outro', DEFAULT_CHORDS[0]!, { bass: false, transpose: 0 }).flatMap(s => s.events.map(e => e.ev)), bar);
    expect(rowLimitError(d, doc.kind)).toBeNull();
  }
});
test('material and algorithm generation finish once for every style and supported metre', () => {
  for (let style = 0; style < 10; style++) for (const meter of METERS) {
    const d = { ...createDraft(), style, meter };
    for (const variant of [0, rhythmMaterial(style, meter).length + 1]) {
      const next = generateRhythm(d, ['outro'], variant).draft;
      checkFinish(eventsOf(next, 'rhythm', 'outro').filter(e => e.voice === 'drum'), stepsPerBar(meter) * 120);
    }
  }
});
test('normalisation preserves bar one and bass, retains instrument velocities, and fills missing instruments', () => {
  const key = cellKey('rhythm', 'outro'), d = createDraft();
  d.cells[key] = { d38: [70, 0, 80, ...Array(13).fill(0), 99, 80], d36: [...Array(17).fill(0), 103], d46: [...Array(18).fill(0), 87], bass: [4, 0, 0, 0, 4] };
  const next = finishGeneratedOutro(d), cell = next.cells[key]!;
  for (const lane of ['d38', 'd36', 'd46']) expect(cell[lane]!.slice(0, 16)).toEqual(d.cells[key]![lane]!.slice(0, 16));
  expect(cell['bass']).toEqual(d.cells[key]!['bass']);
  expect(cell['d36']![16]).toBe(103); expect(cell['d46']![16]).toBe(87);
  expect(finishGeneratedOutro(next)).toEqual(next);
  const empty = finishGeneratedOutro(createDraft()).cells[key]!;
  expect(empty['d36']![16]).toBe(100); expect(empty['d49']![16]).toBe(90);
});
test('row fitting never removes the generated closing cymbal', () => {
  const d = finishGeneratedOutro(createDraft()), key = cellKey('rhythm', 'verse');
  d.cells[key] = Object.fromEntries([42, 44, 46, 49, 51, 52, 55, 57, 59].map(note => [`d${note}`, Array(64).fill(100)]));
  const next = fitDrumRows(d, ['verse', 'outro']).draft;
  checkFinish(eventsOf(next, 'rhythm', 'outro').filter(e => e.voice === 'drum'), 1920);
  expect(rowLimitError(next, 'drum')).toBeNull();
});