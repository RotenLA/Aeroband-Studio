/** Root/anchor shift followed by validation of every sounding technique member. */
import { CHORD_ATTRS, pitchClass, type Chord } from './chords';
export const A9_PITCHES = [9, 1, 4, 7, 11] as const;
const MAJOR = [0, 2, 4, 5, 7, 9, 11];
const DORIAN = [0, 2, 3, 5, 7, 9, 10];
const MIXOLYDIAN = [0, 2, 4, 5, 7, 9, 10];
const CHORD_SCALES: Record<string, readonly number[]> = {
  Maj: MAJOR, maj7: MAJOR, maj9: MAJOR, '6': MAJOR, add9: MAJOR, add11: MAJOR, '5': MAJOR,
  m: DORIAN, m7: DORIAN, m9: DORIAN, m11: DORIAN, m6: DORIAN,
  '7': MIXOLYDIAN, '9': MIXOLYDIAN, '11': MIXOLYDIAN, '7sus4': MIXOLYDIAN, '7sus2': MIXOLYDIAN, sus4: MIXOLYDIAN, sus2: MIXOLYDIAN,
  'maj7#11': [0, 2, 4, 6, 7, 9, 11],
  m7b5: [0, 1, 3, 5, 6, 8, 10],
  dim: [0, 2, 3, 5, 6, 8, 9, 11], dim7: [0, 2, 3, 5, 6, 8, 9, 11],
  mM7: [0, 2, 3, 5, 7, 9, 11], aug: [0, 2, 4, 6, 8, 10],
};
export function bassAllowedPitches(chord: Chord): number[] {
  const root = pitchClass(chord);
  return (CHORD_SCALES[CHORD_ATTRS[chord.attr] ?? 'Maj'] ?? MAJOR).map(n => (root + n) % 12);
}
export const nearestRootShift = (from: number, to: number) => ((to - from + 18) % 12 + 12) % 12 - 6;
/** Equal-distance ties choose the lower note, consistently in offline and live conversion. */
export function nearestAllowed(note: number, allowed: readonly number[]): number {
  for (let distance = 0; distance <= 6; distance++) {
    for (const n of distance ? [note - distance, note + distance] : [note]) {
      if (allowed.includes(((n % 12) + 12) % 12)) return n;
    }
  }
  return note;
}
export function mapBassPitch(note: number, anchor: number, chord: Chord, scale: readonly number[] = []): number {
  const delta = nearestRootShift(9, pitchClass(chord));
  const allowed = [...new Set([...bassAllowedPitches(chord), ...scale])];
  // Lift the anchor and every member once, before snapping; never retune sounding notes.
  const octave = anchor + delta < 36 ? 12 : 0;
  const target = anchor + delta + octave;
  const shifted = note + delta + octave + nearestAllowed(target, allowed) - target;
  // Keep the shared anchor shift when legal; chromatic approaches must also comply.
  return nearestAllowed(shifted, allowed);
}

/** Harmonic anticipation only: never changes the note's timestamp or sounding notes. */
export const CHORD_ANTICIPATION = 1 / 16; // quarter-note beats: 30 ticks at PPQ480
export function harmonicPosition(position: number, cellBeats: number): number {
  const next = Math.ceil(position / cellBeats) * cellBeats;
  return next - position <= CHORD_ANTICIPATION + 1e-7 ? next : position;
}
