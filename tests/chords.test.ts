import { describe, expect, test } from 'bun:test';
import { chordName, chordRuleList, parseChordRules, pitchClass, DEFAULT_CHORDS, CHORD_ATTRS } from '@/lib/chords';

describe('one-touch chords', () => {
  test('root + accidental + attribute naming', () => {
    expect(chordName({ letter: 0, acc: 1, attr: CHORD_ATTRS.indexOf('m7') })).toBe('C#m7');
    expect(chordName({ letter: 6, acc: -1, attr: 0 })).toBe('Bb');
    expect(pitchClass({ letter: 1, acc: -2, attr: 0 })).toBe(0); // Dbb = C
    expect(pitchClass({ letter: 6, acc: 2, attr: 0 })).toBe(1); // B## = C#
  });
  test('one-click chord entry carries slot, key, guitar 6→1 and piano parts', () => {
    const { cmd, payload: p } = chordRuleList(DEFAULT_CHORDS);
    expect(cmd).toBe(0x80);
    expect(p[0]).toBe(0); expect(p[1]).toBe(7); expect(p.length).toBe(2 + 7 * 13);
    expect(Array.from(p.slice(2, 15))).toEqual([0, 0, 0x7f, 3, 2, 0, 1, 0, 0, 4, 7, 0x7f, 0x7f]);
    expect(p[15]).toBe(1); expect(p[16]).toBe(2); // fret 2 = Dm, key D
  });
  test('rule list round-trips', () => {
    const chords = DEFAULT_CHORDS.map((c, i) => (i === 3 ? { letter: 4, acc: 1, attr: CHORD_ATTRS.indexOf('dim7') } : c));
    expect(parseChordRules(chordRuleList(chords).payload)?.map(chordName)).toEqual(chords.map(chordName));
    expect(parseChordRules([0])).toBeNull();
  });
  test('C major keeps workbook string 6 first and string 1 last, piano unchanged', () => {
    const { payload } = chordRuleList([{letter:0,acc:0,attr:0}]);
    expect(Array.from(payload.slice(4,10))).toEqual([127,3,2,0,1,0]);
    expect(Array.from(payload.slice(10,15))).toEqual([0,4,7,127,127]);
  });
});
