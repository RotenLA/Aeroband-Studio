/** Two-stage pitch mapping. Technique anchors move the entire group by one offset. */
import { chordPiano, pitchClass, MUTE, type Chord } from './chords';
export const A9_PITCHES = [9, 1, 4, 7, 11] as const;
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
  const allowed = [...new Set([...chordPiano(chord).filter(n => n !== MUTE), ...scale])];
  // Lift the anchor and every member once, before snapping; never retune sounding notes.
  const octave = anchor + delta < 36 ? 12 : 0;
  const target = anchor + delta + octave;
  return note + delta + octave + nearestAllowed(target, allowed) - target;
}

/** Harmonic anticipation only: never changes the note's timestamp or sounding notes. */
export const CHORD_ANTICIPATION = 1 / 16; // quarter-note beats: 30 ticks at PPQ480
export function harmonicPosition(position: number, cellBeats: number): number {
  const next = Math.ceil(position / cellBeats) * cellBeats;
  return next - position <= CHORD_ANTICIPATION + 1e-7 ? next : position;
}
