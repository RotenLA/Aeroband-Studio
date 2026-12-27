import { expect, test } from 'bun:test';
import { createDraft, cellKey, hitCount, patternHasTone, setFretStep } from '../src/lib/creation';
import { stripAudition, wholeAudition } from '../src/lib/creationAudition';
import { DEFAULT_CHORDS } from '../src/lib/chords';
import { builtinCatalog, builtinStyleDiscs, editingDiscDraft, docTone, validateDisc } from '../src/lib/discLibrary';
import { hardwareCommands, rowLimitError } from '../src/lib/creationHardware';

const options = { style: true, bass: false, transpose: 0 };
function filled() {
  let d = createDraft();
  for (const track of ['part1', 'part2'] as const) for (const pattern of ['pick', 'strum'] as const)
    d = setFretStep(d, track, pattern, 0, { note: 0, vel: 80 });
  return d;
}
test('empty part1 locks both patterns and neither strip nor whole audition emits it; restoring tone keeps notes', () => {
  const d = filled(), cells = JSON.stringify(d.cells);
  for (const pattern of ['pick', 'strum'] as const) {
    expect(patternHasTone(d, 'part1', pattern)).toBe(false);
    expect(stripAudition(d, 'part1', pattern, DEFAULT_CHORDS[0]!, options)).toEqual([]);
  }
  expect(wholeAudition(d, options).flatMap(s => s.events).some(e => e.track === 'part1')).toBe(false);
  d.tones.part1 = 'saved';
  expect(patternHasTone(d, 'part1', 'pick')).toBe(true);
  expect(stripAudition(d, 'part1', 'pick', DEFAULT_CHORDS[0]!, options)).toHaveLength(1);
  expect(JSON.stringify(d.cells)).toBe(cells);
});
test('a part1 tone missing from the current saved list is also silent', () => {
  const d = filled(); d.tones.part1 = 'deleted';
  expect(stripAudition(d, 'part1', 'pick', DEFAULT_CHORDS[0]!, { ...options, part1Available: false })).toEqual([]);
  expect(wholeAudition(d, { ...options, part1Available: false }).flatMap(s => s.events).some(e => e.track === 'part1')).toBe(false);
});
test('part2 empty tones independently lock and silence their own pattern, including the closing strum', () => {
  for (const empty of ['pick', 'strum'] as const) {
    const d = filled(); d.tones.part2Pick = 'GA010'; d.tones.part2Strum = 'KA000';
    d.tones[empty === 'pick' ? 'part2Pick' : 'part2Strum'] = 'NN000';
    const other = empty === 'pick' ? 'strum' : 'pick';
    expect(patternHasTone(d, 'part2', empty)).toBe(false);
    expect(patternHasTone(d, 'part2', other)).toBe(true);
    expect(stripAudition(d, 'part2', empty, DEFAULT_CHORDS[0]!, options)).toEqual([]);
    expect(stripAudition(d, 'part2', other, DEFAULT_CHORDS[0]!, options)).toHaveLength(1);
    const plan = wholeAudition(d, options);
    expect(plan.flatMap(s => s.events).filter(e => e.track === 'part2' && e.pattern === empty)).toEqual([]);
    if (empty === 'strum') expect(plan.at(-1)?.events.filter(e => e.track === 'part2')).toEqual([]);
  }
});
test('all empty tones with populated cells have no whole audition at all', () => {
  const d = filled(); d.tones.part2Pick = 'NN000';
  expect(wholeAudition(d, options)).toEqual([]);
});
test('opening an unnamed disc shows its current localized name without mutating its stored material', () => {
  const doc = builtinCatalog()[0]!;
  const before = JSON.stringify(doc);
  expect(editingDiscDraft(doc, 'zh').name).toBe('流行01');
  expect(editingDiscDraft(doc, 'en').name).toBe('Pop01');
  const draft = editingDiscDraft(doc, 'zh'); draft.cells = {};
  expect(JSON.stringify(doc)).toBe(before);
  expect(editingDiscDraft({ ...doc, draft: { ...doc.draft, name: '我的歌曲' } }, 'en').name).toBe('我的歌曲');
});
test('first beginner batch is Pop/Rock/Folk only, valid, unique, fully populated and within both row limits', () => {
  const docs = builtinStyleDiscs();
  expect(docs.map(d => d.draft.style)).toEqual([0, 1, 2]);
  expect(docs.map(d => d.kind)).toEqual(['style', 'style', 'style']);
  const catalog = builtinCatalog(); expect(new Set(catalog.map(d => d.cfgId)).size).toBe(catalog.length);
  for (const doc of docs) {
    expect(validateDisc(doc)).toBe(true);
    expect(doc.draft.meter).toEqual([4, 4]);
    expect(rowLimitError(doc.draft, 'style')).toBeNull();
    for (const t of ['part1', 'part2'] as const) for (const p of ['pick', 'strum'] as const)
      expect(hitCount(doc.draft.cells[cellKey(t, p)])).toBeGreaterThan(0);
    const commands = hardwareCommands({ ...doc, tone: docTone(doc) });
    expect(commands.filter(c => c.cmd === 0x3a)).toHaveLength(5);
    expect(commands.filter(c => c.cmd === 0x3f).map(c => c.payload[0])).toEqual([14, 15, 16, 17, 18]);
  }
});