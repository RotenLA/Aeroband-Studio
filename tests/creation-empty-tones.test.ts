import { expect, test } from 'bun:test';
import { createDraft, cellKey, hitCount, patternHasTone, setFretStep } from '../src/lib/creation';
import { builtinCatalog, builtinStyleDiscs, editingDiscDraft, docTone, validateDisc } from '../src/lib/discLibrary';
import { auditionPlan, hardwareCommands, rowLimitError } from '../src/lib/creationHardware';

function filled() {
  let d = createDraft();
  for (const track of ['part1', 'part2'] as const) for (const pattern of ['pick', 'strum'] as const)
    d = setFretStep(d, track, pattern, 0, { note: 0, vel: 80 });
  return d;
}
const tone = { timbre: 'GA000', fx: Array.from({ length: 5 }, (_, slot) => Uint8Array.from([slot, ...Array(21).fill(0)])) };
const whole = (d: ReturnType<typeof filled>, t: typeof tone | null) => auditionPlan({ kind: 'style', draft: d, tone: t }, { type: 'whole' });
test('empty part1 is left out of the audition bitmap; restoring tone keeps notes', () => {
  const d = filled(), cells = JSON.stringify(d.cells);
  for (const pattern of ['pick', 'strum'] as const) expect(patternHasTone(d, 'part1', pattern)).toBe(false);
  expect(whole(d, null)!.parts & 3).toBe(0);
  d.tones.part1 = 'saved';
  expect(patternHasTone(d, 'part1', 'pick')).toBe(true);
  expect(whole(d, tone)!.parts & 3).toBe(3);
  expect(JSON.stringify(d.cells)).toBe(cells);
});
test('part2 empty tones independently lock and silence their own pattern', () => {
  for (const empty of ['pick', 'strum'] as const) {
    const d = filled(); d.tones.part2Pick = 'GA010'; d.tones.part2Strum = 'KA000';
    d.tones[empty === 'pick' ? 'part2Pick' : 'part2Strum'] = 'NN000';
    const other = empty === 'pick' ? 'strum' : 'pick';
    expect(patternHasTone(d, 'part2', empty)).toBe(false);
    expect(patternHasTone(d, 'part2', other)).toBe(true);
    expect(auditionPlan({ kind: 'style', draft: d, tone: null }, { type: 'cell', track: 'part2', section: empty })).toBeNull();
    expect(whole(d, null)!.parts).toBe(empty === 'pick' ? 8 : 4);
  }
});
test('all empty tones with populated cells have no audition at all', () => {
  const d = filled(); d.tones.part2Pick = 'NN000'; d.tones.part2Strum = 'NN000';
  expect(whole(d, null)).toBeNull();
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