import { expect, test } from 'bun:test';
import { DrumEngine } from '@/lib/drumEngine';
import { bassAllowedFor, mapBassPitch } from '@/lib/bassMapping';
import { transposeChord, chordName } from '@/lib/chords';
import { createChordPages, transposePages } from '@/lib/chordTrack';
import { scalePitches } from '@/lib/songbook';

const C_MAJOR = scalePitches(0, 0);

test('in-scale chord root uses the scale pitch classes', () => {
  // Dm7 in C major: the scale set applies
  expect(bassAllowedFor({ letter: 1, acc: 0, attr: 5 }, C_MAJOR).sort((a, b) => a - b)).toEqual([0, 2, 4, 5, 7, 9, 11]);
  // Fmaj7 in C major uses the scale (B natural), not its own Ionian (B♭)
  expect(bassAllowedFor({ letter: 3, acc: 0, attr: 4 }, C_MAJOR)).toContain(11);
  expect(bassAllowedFor({ letter: 3, acc: 0, attr: 4 }, C_MAJOR)).not.toContain(10);
});

test('out-of-scale chord root keeps its own chord scale', () => {
  // E♭maj7 in C major: root 3 is not in C major, so E♭ Ionian applies
  const allowed = bassAllowedFor({ letter: 2, acc: -1, attr: 4 }, C_MAJOR);
  expect(allowed.sort((a, b) => a - b)).toEqual([0, 2, 3, 5, 7, 8, 10]);
});

test('snapping still uses the %12 nearest rule against the chosen set', () => {
  // Fmaj7 in C major: note 46 (B♭) is not allowed → nearest 45/47 tie, no previous, 80% low
  expect(mapBassPitch(46 - 8 + 0, 46 - 8, { letter: 3, acc: 0, attr: 4 }, C_MAJOR, { random: () => 0 })).toBe(45);
});

test('scale root change moves every chord by the same semitones', () => {
  // C major → D major: G becomes A
  expect(chordName(transposeChord({ letter: 4, acc: 0, attr: 0 }, 2))).toBe('A');
  expect(chordName(transposeChord({ letter: 4, acc: 0, attr: 5 }, 3, true))).toBe('Bbm7');
  const pages = transposePages(createChordPages(), 2, false);
  expect(chordName(pages.verse.bars[0]![0]!)).toBe('Bm9');
  expect(pages.verse.bars[0]![1]).toBeNull();
});

test('capo shifts only the final bass Note On and the release uses the sent pitch', () => {
  const engine = new DrumEngine(), sent: number[][] = [];
  engine.setOutput(d => sent.push(d)); engine.setBass(true);
  engine.setLiveChord(true, { letter: 5, acc: 0, attr: 1 });
  engine.setCapo(-1);
  engine['transport'] = { render: () => [{ note: 45, velocity: 70, beat: 0, channel: 6, duration: 1 }], section: 'verse', musicalOrigin: 0, chordBeat: 0, chordSection: 'verse', current: null, done: false } as unknown as NonNullable<typeof engine['transport']>;
  sent.length = 0; engine['tick']();
  expect(sent.find(d => d[0] === 0x96)?.[1]).toBe(44);
  engine.setCapo(3);
  engine['transport'] = { render: () => [], section: 'verse', musicalOrigin: 0, chordBeat: 0, chordSection: 'verse', current: null, done: false } as unknown as NonNullable<typeof engine['transport']>;
  engine['releases'].forEach(r => { r.beat = 0; });
  sent.length = 0; engine['tick']();
  expect(sent.find(d => d[0] === 0x86)?.[1]).toBe(44);
  engine.halt();
});
