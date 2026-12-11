import { describe, expect, test } from 'bun:test';
import { chordName, chordRuleList, parseChordRules, pitchClass, DEFAULT_CHORDS, CHORD_ATTRS } from '@/lib/chords';

describe('one-touch chords', () => {
  test('root + accidental + attribute naming', () => {
    expect(chordName({ letter: 0, acc: 1, attr: CHORD_ATTRS.indexOf('m7') })).toBe('C#m7');
    expect(chordName({ letter: 6, acc: -1, attr: 0 })).toBe('Bb');
    expect(pitchClass({ letter: 1, acc: -2, attr: 0 })).toBe(0); // Dbb = C
    expect(pitchClass({ letter: 6, acc: 2, attr: 0 })).toBe(1); // B## = C#
  });
  test('C Maj uses the workbook fingering, strings 6→1', () => {
    const p = chordRuleList(DEFAULT_CHORDS).payload;
    expect(p[0]).toBe(0); expect(p[1]).toBe(7); expect(p.length).toBe(2 + 7 * 12);
    expect(Array.from(p.slice(2, 14))).toEqual([1, 0, 0, 0, 0, 1, 0x7f, 3, 2, 0, 1, 0]);
  });
  test('rule list round-trips', () => {
    const chords = DEFAULT_CHORDS.map((c, i) => (i === 3 ? { letter: 4, acc: 1, attr: CHORD_ATTRS.indexOf('dim7') } : c));
    expect(parseChordRules(chordRuleList(chords).payload)?.map(chordName)).toEqual(chords.map(chordName));
    expect(parseChordRules([0])).toBeNull();
  });
});
