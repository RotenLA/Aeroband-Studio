import { expect, test } from 'bun:test';
import { encodeFrame, hex } from '../src/lib/protocol/frame';
import { LEFT_HAND_GET, LEFT_HAND_RESET, clampLeftHand, leftHandSet, parseLeftHand } from '../src/lib/protocol/leftHand';
import { mixerGetMute, mixerGetValue, mixerMuteWrite, mixerPartsFor, mixerValueWrite, parseMixerMute, parseMixerValue } from '../src/lib/protocol/mixer';
import { translateText } from '../src/lib/i18n/translate';
import { PEDAL_CMD } from '../src/lib/pedal';

const frame = (c: { op?: number; cmd: number; payload: Uint8Array; flags?: number }) => hex(encodeFrame({ source: 0x0B, target: 0x02, flags: c.flags ?? 0x40, op: c.op ?? 3, cmd: c.cmd, idx: 1, payload: c.payload }));

// Frames supplied by the algorithm team (sequence 01).
test('left hand read is 0x0E/0x1C with target 01', () => {
  expect(frame(LEFT_HAND_GET)).toBe('5A 5A 5C 0B 02 40 0E 1C 01 01 00 07 01');
});
test('left hand set sends echo / hammer-on / pull-off 1:1 as little-endian uint16', () => {
  expect(frame(leftHandSet({ echo: 8, hammer: 50, pull: 70 }))).toBe('5A 5A CA 0B 02 40 0E 1B 01 08 00 30 01 06 08 00 32 00 46 00');
});
test('restoring firmware defaults sends parameter length 0', () => {
  expect(frame(LEFT_HAND_RESET)).toBe('5A 5A B6 0B 02 40 0E 1B 01 02 00 15 01 00');
});
test('left hand values are limited to 1~100 and replies decode the same three fields', () => {
  for (const bad of [0, 101, 1.5]) expect(() => leftHandSet({ echo: bad, hammer: 50, pull: 50 })).toThrow();
  expect(parseLeftHand([1, 6, 1, 0, 100, 0, 100, 0])).toEqual({ echo: 1, hammer: 100, pull: 100 });
  expect(parseLeftHand([1, 6, 8, 0, 50, 0, 70, 0, 0, 0, 0])).toEqual({ echo: 8, hammer: 50, pull: 70 });
  expect(parseLeftHand([0])).toBeNull(); expect(parseLeftHand([0, 6, 1, 0, 1, 0, 1, 0])).toBeNull();
  expect(clampLeftHand({ echo: 0, hammer: 300, pull: 70 })).toEqual({ echo: 1, hammer: 100, pull: 70 });
});

test('free and intermediate mix performance and drums; beginner adds part 2 (part 1 is the performance part)', () => {
  expect(mixerPartsFor(0)).toEqual(['performance', 'bass', 'drums']);
  expect(mixerPartsFor(1)).toEqual(['performance', 'bass', 'drums']);
  expect(mixerPartsFor(2)).toEqual(['performance', 'part2', 'bass', 'drums']);
});
test('mixer volume is 0x63 inst/kid/value 0~100 followed by the 0x68 refresh', () => {
  expect(mixerValueWrite('performance', 80).map(c => [c.cmd, ...c.payload])).toEqual([[0x63, 0, 1, 80], [0x68, 0, 1]]);
  expect(mixerValueWrite('drums', 0).map(c => [c.cmd, ...c.payload])).toEqual([[0x63, 0, 4, 0], [0x68, 0, 4]]);
  expect(mixerValueWrite('part2', 100).map(c => [c.cmd, ...c.payload])).toEqual([[0x63, 0, 6, 100], [0x68, 0, 6]]);
  for (const bad of [-1, 101, 2.5]) expect(() => mixerValueWrite('drums', bad)).toThrow();
});
test('mixer mute is 0x65 on the mute kid followed by the 0x68 refresh', () => {
  expect(mixerMuteWrite('performance', true).map(c => [c.cmd, ...c.payload])).toEqual([[0x65, 0, 8, 1], [0x68, 0, 8]]);
  expect(mixerMuteWrite('drums', false).map(c => [c.cmd, ...c.payload])).toEqual([[0x65, 0, 11, 0], [0x68, 0, 11]]);
  // Kid 13 is outside the documented refresh range 1~12, so it is applied through ALL.
  expect(mixerMuteWrite('part2', true).map(c => [c.cmd, ...c.payload])).toEqual([[0x65, 0, 13, 1], [0x68, 0, 0]]);
});
test('mixer reads echo inst and kid; other replies give no value', () => {
  expect([mixerGetValue('drums').cmd, ...mixerGetValue('drums').payload]).toEqual([0x64, 0, 4]);
  expect([mixerGetMute('drums').cmd, ...mixerGetMute('drums').payload]).toEqual([0x66, 0, 11]);
  expect(parseMixerValue('drums', [0, 4, 71])).toBe(71); expect(parseMixerValue('drums', [0, 1, 71])).toBeNull(); expect(parseMixerValue('drums', [0])).toBeNull(); expect(parseMixerValue('drums', [0, 4, 101])).toBeNull();
  expect(parseMixerMute('part2', [0, 13, 1])).toBe(true); expect(parseMixerMute('part2', [0, 13, 2])).toBeNull();
});

test('the Chorus effect is 合唱 in Chinese while the song section 副歌 is still Chorus in English', () => {
  expect(translateText('Chorus', 'zh')).toBe('合唱');
  expect(translateText('副歌', 'en')).toBe('Chorus');
});
test('play modes are named Free / Intermediate / Beginner', () => {
  expect(['自由', '进阶', '新手'].map(m => translateText(m, 'en'))).toEqual(['Free', 'Intermediate', 'Beginner']);
  expect(translateText('进阶模式', 'en')).toBe('Advanced Mode');
});
test('BPM sent to the guitar never goes below 40', () => {
  expect([...PEDAL_CMD.bpm(20).payload]).toEqual([40, 0]);
});
