import { describe, expect, test } from 'bun:test';
import { chordName, chordSlotSet, chordSlotWrite, parseChordRules, pitchClass, DEFAULT_CHORDS, CHORD_ATTRS } from '@/lib/chords';

describe('one-touch chords', () => {
  test('root + accidental + attribute naming', () => {
    expect(chordName({ letter: 0, acc: 1, attr: CHORD_ATTRS.indexOf('m7') })).toBe('C#m7');
    expect(chordName({ letter: 6, acc: -1, attr: 0 })).toBe('Bb');
    expect(pitchClass({ letter: 1, acc: -2, attr: 0 })).toBe(0); // Dbb = C
    expect(pitchClass({ letter: 6, acc: 2, attr: 0 })).toBe(1); // B## = C#
  });
  test('one selected fret sends 15 bytes: inst 0, count 1, then the slot entry', () => {
    const { cmd, payload: p } = chordSlotSet(0, { letter: 0, acc: 0, attr: 0 });
    expect(cmd).toBe(0x80);
    expect(p.length).toBe(15);
    expect(Array.from(p)).toEqual([0, 1, 0, 0, 127, 3, 2, 0, 1, 0, 0, 4, 7, 127, 127]);
  });
  test('readback uses workbook string order in the existing inst/count reply', () => {
    const chords = DEFAULT_CHORDS.map((c, i) => (i === 3 ? { letter: 4, acc: 1, attr: CHORD_ATTRS.indexOf('dim7') } : c));
    const payload = [0, 7, ...chords.flatMap((c, i) => Array.from(chordSlotSet(i, c).payload).slice(2))];
    expect(parseChordRules(payload)?.map(chordName)).toEqual(chords.map(chordName));
    expect(parseChordRules([0])).toBeNull();
  });
  test('D uses the actual workbook shape, not a substituted open-position chord', () => {
    expect(Array.from(chordSlotSet(0, { letter: 1, acc: 0, attr: 0 }).payload)).toEqual([0, 1, 0, 2, 127, 5, 4, 2, 3, 2, 2, 6, 9, 127, 127]);
  });
  test('G preserves guitar strings six to one and all five piano notes', () => {
    expect(Array.from(chordSlotSet(0, { letter: 4, acc: 0, attr: 0 }).payload)).toEqual([0, 1, 0, 7, 127, 10, 9, 7, 8, 7, 7, 11, 2, 127, 127]);
  });
  test('B sharp, C and D double-flat all use key zero and group zero data', () => {
    for (const c of [{letter:6,acc:1,attr:0}, {letter:0,acc:0,attr:0}, {letter:1,acc:-2,attr:0}]) {
      expect(pitchClass(c)).toBe(0);
      expect(Array.from(chordSlotSet(0, c).payload)).toEqual([0, 1, 0, 0, 127, 3, 2, 0, 1, 0, 0, 4, 7, 127, 127]);
    }
  });
  test('fret seven maps to slot six and sends only its own write plus refresh', () => {
    const commands = chordSlotWrite(6, {letter:0,acc:0,attr:0});
    expect(commands.map(c => c.cmd)).toEqual([0x80, 0x84]);
    expect(Array.from(commands[0]?.payload ?? [])).toEqual([0, 1, 6, 0, 127, 3, 2, 0, 1, 0, 0, 4, 7, 127, 127]);
  });
  test('only slots zero through six are accepted', () => {
    for (const slot of [-1, 7, 0.5]) expect(() => chordSlotSet(slot, {letter:0,acc:0,attr:0})).toThrow();
  });
});
