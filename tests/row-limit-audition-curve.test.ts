import { expect, test } from 'bun:test';
import { createDraft, setFretStep, setStep, sectionsFor, type Draft } from '../src/lib/creation';
import { builtinCatalog } from '../src/lib/discLibrary';
import { drumRecords, hardwareCommands, rowLimitError } from '../src/lib/creationHardware';
import { generateTrack } from '../src/lib/creationGenerate';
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
test('curve packet mode follows the panel: 0 for the three-step simple mode, 1 for the drawn curve', () => {
  const edited = applyCurvePreset(defaultParams(), 'all', 'hard');
  for (const [advanced, mode] of [[false, 0], [true, 1]] as const) {
    const bytes = buildPacket(withCurveMode(edited, advanced));
    for (let string = 0; string < 6; string++) expect(bytes[2 + (3 + string * 6 + 5) * 2]).toBe(mode);
  }
});
test('the guitar force-setting report is applied', () => {
  expect(notificationPatch({ op: 3, cmd: 0xDA, payload: Uint8Array.of(2) })).toEqual({ sensitivity: 2 });
  expect(notificationPatch({ op: 3, cmd: 0xDA, payload: Uint8Array.of(3) })).toBeNull();
});
