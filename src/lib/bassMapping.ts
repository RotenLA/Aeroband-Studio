/** Root/anchor shift followed by validation of every sounding technique member. */
import { CHORD_ATTRS, chordPiano, pitchClass, type Chord } from './chords';
export const A9_PITCHES = [9, 1, 4, 7, 11] as const;
const MAJOR = [0, 2, 4, 5, 7, 9, 11];
const DORIAN = [0, 2, 3, 5, 7, 9, 10];
const MIXOLYDIAN = [0, 2, 4, 5, 7, 9, 10];
const LYDIAN = [0, 2, 4, 6, 7, 9, 11];
const CHORD_SCALES: Record<string, readonly number[]> = {
  Maj: MAJOR, maj7: MAJOR, maj9: MAJOR, '6': MAJOR, add9: MAJOR, add11: MAJOR, '5': MAJOR,
  m: DORIAN, m7: DORIAN, m9: DORIAN, m11: DORIAN, m6: DORIAN,
  '7': MIXOLYDIAN, '9': MIXOLYDIAN, '11': MIXOLYDIAN, '7sus4': MIXOLYDIAN, '7sus2': MIXOLYDIAN, sus4: MIXOLYDIAN, sus2: MIXOLYDIAN,
  'maj7#11': LYDIAN,
  m7b5: [0, 1, 3, 5, 6, 8, 10],
  dim: [0, 2, 3, 5, 6, 8, 9, 11], dim7: [0, 2, 3, 5, 6, 8, 9, 11],
  mM7: [0, 2, 3, 5, 7, 9, 11], aug: [0, 2, 4, 6, 8, 10],
};
export function bassAllowedPitches(chord: Chord): number[] {
  const root = pitchClass(chord);
  return (CHORD_SCALES[CHORD_ATTRS[chord.attr] ?? 'Maj'] ?? MAJOR).map(n => (root + n) % 12);
}
/** Chord interval → scale-degree step above the root, so an altered chord tone replaces the same degree. */
function degreeStep(interval: number, attr: string): number {
  if (interval === 6) return attr.includes('#11') ? 3 : 4;
  if (interval === 9) return attr === 'dim7' ? 6 : 5;
  return [0, 1, 1, 2, 2, 3, 4, 4, 4, 5, 6, 6][interval] ?? 0;
}
/**
 * Key-aware allowed notes (key = natural major, keyPc its tonic).
 * Root in key: the key scale, with each out-of-key chord tone replacing its own degree (E7 in C: G→G#).
 * Root outside the key: the chord's own chord-scale.
 */
export function keyAllowedPitches(chord: Chord, keyPc: number): number[] {
  const rel = ((pitchClass(chord) - keyPc) % 12 + 12) % 12;
  const rootDegree = MAJOR.indexOf(rel);
  if (rootDegree < 0) return bassAllowedPitches(chord);
  const attr = CHORD_ATTRS[chord.attr] ?? 'Maj';
  const scale = [...MAJOR];
  const root = pitchClass(chord);
  // Piano entries are absolute pitch classes (0x7F empty).
  for (const p of chordPiano(chord)) {
    if (p === 0x7f) continue;
    const interval = ((p - root) % 12 + 12) % 12, tone = ((p - keyPc) % 12 + 12) % 12;
    if (!MAJOR.includes(tone)) scale[(rootDegree + degreeStep(interval, attr)) % 7] = tone;
  }
  return [...new Set(scale.map(n => (n + keyPc) % 12))];
}
export const nearestRootShift = (from: number, to: number) => ((to - from + 18) % 12 + 12) % 12 - 6;
export type BassPitchChoice = { previous?: number; random?: () => number; gesture?: boolean };
const mod12 = (note: number) => ((note % 12) + 12) % 12;
/** Stable event hash: no clock, global RNG or loop iteration enters the decision. */
export function bassDecision(seed: string): number {
  let hash = 2166136261;
  for (let i = 0; i < seed.length; i++) hash = Math.imul(hash ^ seed.charCodeAt(i), 16777619);
  hash ^= hash >>> 16;
  hash = Math.imul(hash, 0x85ebca6b);
  hash ^= hash >>> 13;
  return (hash >>> 0) / 4294967296;
}
/** 70/30 chooses a candidate SET, not a random pitch. Gestures stay on chord tones. */
export function bassCandidatePitches(chord: Chord, scale: readonly number[], strong: boolean, gesture: boolean, roll: number): number[] {
  const tones = [...new Set(chordPiano(chord).filter(n => n !== 0x7f).map(mod12))];
  return strong || gesture || roll < .7 ? tones : [...scale];
}
/** Search the nearest absolute neighbours via pitch classes, including octave wrap. */
export function nearestAllowed(note: number, allowed: readonly number[], choice: BassPitchChoice = {}): number {
  const classes = new Set(allowed.map(mod12));
  for (let distance = 0; distance <= 12; distance++) {
    const lower = note - distance, upper = note + distance;
    const down = lower >= 0 && lower <= 127 && classes.has(mod12(lower));
    const up = upper >= 0 && upper <= 127 && classes.has(mod12(upper));
    if (down && up) {
      if (!distance) return note;
      if (choice.previous !== undefined) {
        const dl = Math.abs(lower - choice.previous), du = Math.abs(upper - choice.previous);
        if (dl !== du) return dl < du ? lower : upper;
      }
      return (choice.random ?? Math.random)() < .8 ? lower : upper;
    }
    if (down || up) return down ? lower : upper;
  }
  return note;
}
/** `allowedOverride` replaces the chord-scale (used for the key-aware set); empty keeps the chord-scale. */
export function mapBassPitch(note: number, anchor: number, chord: Chord, allowedOverride: readonly number[] = [], choice: BassPitchChoice = {}): number {
  const delta = nearestRootShift(9, pitchClass(chord));
  const allowed = allowedOverride.length ? [...new Set(allowedOverride)] : bassAllowedPitches(chord);
  // Lift the anchor and every member once, before snapping; never retune sounding notes.
  const octave = anchor + delta < 36 ? 12 : 0;
  let shifted = note + delta + octave;
  if (note !== anchor) {
    // Stable group-wide anchor correction; never randomize the anchor per member.
    const target = anchor + delta + octave;
    shifted += nearestAllowed(target, allowed, { random: () => 0 }) - target;
    return nearestAllowed(shifted, allowed, choice.random ? { random: choice.random } : {});
  }
  if (choice.gesture) return nearestAllowed(shifted, allowed, { random: () => 0 });
  // Ordinary notes have exactly one snap, with the previous sounding note as context.
  return nearestAllowed(shifted, allowed, choice);
}

/** Harmonic anticipation only: never changes the note's timestamp or sounding notes. */
export const CHORD_ANTICIPATION = 1 / 16; // quarter-note beats: 30 ticks at PPQ480
export function harmonicPosition(position: number, cellBeats: number): number {
  const next = Math.ceil(position / cellBeats) * cellBeats;
  return next - position <= CHORD_ANTICIPATION + 1e-7 ? next : position;
}

/** Keys: 70/30 chord tone/scale sets for 45..72, 50/50 above 72; strong positions stay on chord tones. */
export const KEYS_LOWEST = 45;
export function keysCandidatePitches(chord: Chord, scale: readonly number[], strong: boolean, shifted: number, roll: number): number[] {
  const tones = [...new Set(chordPiano(chord).filter(n => n !== 0x7f).map(mod12))];
  return strong || roll < (shifted > 72 ? .5 : .7) ? tones : [...scale];
}
/** Offline material is rooted on C; one nearest root shift, then one snap. Notes below 45 return null (not sent). */
export function mapKeysPitch(note: number, chord: Chord, allowed: readonly number[], random: () => number): number | null {
  const shifted = note + nearestRootShift(0, pitchClass(chord));
  const mapped = nearestAllowed(shifted, allowed, { random });
  return mapped < KEYS_LOWEST ? null : mapped;
}
/** Same-pitch collision: under a 32nd note (1/8 beat) the later note is dropped; otherwise the older one is cut first. */
export const SAME_PITCH_WINDOW = 1 / 8;
export const samePitchAction = (soundingSince: number | undefined, beat: number): 'send' | 'drop' | 'cut' =>
  soundingSince === undefined ? 'send' : beat - soundingSince < SAME_PITCH_WINDOW - 1e-9 ? 'drop' : 'cut';
