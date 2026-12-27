import { expect, test } from 'bun:test';
import { createDraft, setFretStep, setStep, sectionsFor, type Draft } from '../src/lib/creation';
import { builtinCatalog } from '../src/lib/discLibrary';
import { drumRecords, hardwareCommands, rowLimitError } from '../src/lib/creationHardware';
import { generateTrack } from '../src/lib/creationGenerate';
import { CreationPlayer, part2ProgramMessages } from '../src/lib/creationPlayer';
import { stripAudition } from '../src/lib/creationAudition';
import { DEFAULT_CHORDS } from '../src/lib/chords';
import { buildPacket, defaultParams } from '../src/lib/ag2Curve';
import { applyCurvePreset, withCurveMode } from '../src/lib/curveEditing';
import { notificationPatch } from '../src/lib/protocol/notifications';

const overLong = () => {
  let d: Draft = { ...createDraft(), loopBars: { verse: 8, chorus: 8, bridge: 8 } };
  for (const section of ['verse', 'chorus', 'bridge'] as const) for (let i = 0; i < 128; i++) for (const lane of ['d36', 'd42']) d = setStep(d, 'rhythm', section, lane, i, 90);
  return d;
};

test('every built-in disc fits the 500-row hardware limit', () => {
  for (const doc of builtinCatalog()) expect(drumRecords(doc.draft).length).toBeLessThanOrEqual(500);
});
test('a longer drum file is refused for the guitar but can still be kept locally', () => {
  const d = overLong(), doc = { cfgId: 160001, kind: 'drum' as const, draft: d, nameZh: '', nameEn: '', tone: null };
  expect(rowLimitError(d, 'drum')).toContain('500');
  expect(() => hardwareCommands(doc)).toThrow('500');
  expect(() => hardwareCommands(doc, undefined, true)).not.toThrow();
});
test('generating whole drum tracks stays within 500 rows at 8-bar loops, for every style and metre', () => {
  for (let style = 0; style < 10; style++) for (const meter of [[4, 4], [3, 4], [2, 4], [6, 8]] as const) for (let variant = 0; variant < 3; variant++) {
    const base: Draft = { ...createDraft(), style, meter: [meter[0], meter[1]], loopBars: { verse: 8, chorus: 8, bridge: 8 } };
    const out = generateTrack(base, 'rhythm', sectionsFor('rhythm').map(s => s.id), variant).draft;
    expect(drumRecords(out).length).toBeLessThanOrEqual(500);
  }
});
test('part 2 tones select body on channel 11 and effects on channel 12, bank 0', () => {
  expect(part2ProgramMessages('GA010')).toEqual([[0xBB, 0, 0], [0xCB, 54], [0xBC, 0, 0], [0xCC, 100]]);
  expect(part2ProgramMessages('KA000')).toEqual([[0xBB, 0, 0], [0xCB, 65], [0xBC, 0, 0], [0xCC, 109]]);
  expect(part2ProgramMessages('NN000')).toEqual([]);
});
test('each part 2 pattern auditions with its own tone, sent before its first note', () => {
  let d = createDraft();
  d.tones.part2Strum = 'KA000';
  d = setFretStep(d, 'part2', 'pick', 0, { note: 0, vel: 80 }); d = setFretStep(d, 'part2', 'strum', 0, { note: 2, vel: 80 });
  for (const [pattern, program] of [['pick', 54], ['strum', 65]] as const) {
    const sent: number[][] = []; let now = 0; let run = () => {};
    const player = new CreationPlayer({ now: () => now, repeat: r => { run = r; return 1 as never; }, cancel: () => {} });
    player.start({ source: () => stripAudition(d, 'part2', pattern, DEFAULT_CHORDS[0]!, { bass: false, transpose: 0 }), loop: false, bpm: 120, chordNote: null, send: data => sent.push(data), onStep: () => {}, onEnd: () => {},
      context: { bass: false, chord: [64, 60, 55, 52, 48, 40], part2Tones: { pick: 'GA010', strum: 'KA000' } } });
    for (; now < 400; now += 10) run();
    const change = sent.findIndex(m => m[0] === 0xCB), note = sent.findIndex(m => m[0] === 0x9B);
    expect(sent[change]).toEqual([0xCB, program]);
    expect(note).toBeGreaterThan(change);
    player.stop();
  }
});
test('curve packet mode follows the panel: 0 for the three-step simple mode, 1 for the drawn curve', () => {
  const edited = applyCurvePreset(defaultParams(), 'all', 'hard');
  for (const [advanced, mode] of [[false, 0], [true, 1]] as const) {
    const bytes = buildPacket(withCurveMode(edited, advanced));
    for (let string = 0; string < 6; string++) expect(bytes[4 + (3 + string * 6 + 5) * 2]).toBe(mode);
  }
});
test('the guitar force-setting report is applied', () => {
  expect(notificationPatch({ op: 3, cmd: 0xDA, payload: Uint8Array.of(2) })).toEqual({ sensitivity: 2 });
  expect(notificationPatch({ op: 3, cmd: 0xDA, payload: Uint8Array.of(3) })).toBeNull();
});
