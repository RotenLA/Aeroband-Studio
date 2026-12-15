import { describe, expect, test } from 'bun:test';
import { chordName } from '@/lib/chords';
import { chordLabel, inKey, keyName, toDegree } from '@/lib/musicKey';
import { keyAllowedPitches } from '@/lib/bassMapping';
const D = { letter: 1, acc: 0 }, C = { letter: 0, acc: 0 };
const sorted = (a: number[]) => [...a].sort((x, y) => x - y);
describe('key and degrees', () => {
  test('D key spells the demo progression from degrees', () => {
    expect(chordName(inKey({ letter: 5, acc: 0, attr: 20 }, D))).toBe('Bm9');
    expect(chordName(inKey({ letter: 1, acc: 0, attr: 5 }, D))).toBe('Em7');
    expect(chordName(inKey({ letter: 2, acc: 0, attr: 1 }, D))).toBe('F#m');
  });
  test('F in D is the flattened third degree, shown as F', () => {
    const deg = toDegree({ letter: 3, acc: 0, attr: 0 }, D);
    expect(deg).toEqual({ letter: 2, acc: -1, attr: 0 });
    expect(chordLabel(deg, D, 'chord').root).toBe('F');
    expect(chordLabel(deg, D, 'degree').root).toBe('♭III');
  });
  test('numerals are uppercase and only a major triad omits its quality', () => {
    expect(chordLabel({ letter: 5, acc: 0, attr: 20 }, C, 'degree')).toEqual({ root: 'VI', suffix: 'm9' });
    expect(chordLabel({ letter: 2, acc: 0, attr: 1 }, C, 'degree')).toEqual({ root: 'III', suffix: 'm' });
    expect(chordLabel({ letter: 3, acc: 0, attr: 0 }, C, 'degree')).toEqual({ root: 'IV', suffix: '' });
    expect(chordLabel({ letter: 4, acc: 0, attr: 6 }, C, 'degree')).toEqual({ root: 'V', suffix: '7' });
  });
  test('key names keep the chosen spelling', () => { expect(keyName({ letter: 1, acc: 1 })).toBe('D#'); expect(keyName({ letter: 1, acc: -1 })).toBe('Db'); });
});
describe('key-aware bass notes', () => {
  test('diatonic chords use the key scale (Am9 in C has no F#)', () => expect(sorted(keyAllowedPitches({ letter: 5, acc: 0, attr: 20 }, 0))).toEqual([0, 2, 4, 5, 7, 9, 11]));
  test('E7 in C replaces G with G# only', () => expect(sorted(keyAllowedPitches({ letter: 2, acc: 0, attr: 6 }, 0))).toEqual([0, 2, 4, 5, 8, 9, 11]));
  test('out-of-key root keeps its chord-scale (Db in C → Db major)', () => expect(sorted(keyAllowedPitches({ letter: 1, acc: -1, attr: 0 }, 0))).toEqual([0, 1, 3, 5, 6, 8, 10]));
  test('same degrees in D give D major', () => expect(sorted(keyAllowedPitches({ letter: 6, acc: 0, attr: 20 }, 2))).toEqual([1, 2, 4, 6, 7, 9, 11]));
});
