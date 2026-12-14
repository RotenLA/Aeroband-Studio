/** Chord-track presentation state (8 bars, ≤4 chords per bar). Bass shares the accompaniment clock. */
import type { Chord } from '@/lib/chords';
export type TrackTs = readonly [number, number];
/** 12/8 is excluded: a bar cannot hold its subdivisions. */
import { transposeChord } from './chords';
export const TRACK_TS: readonly TrackTs[] = [[4, 4], [3, 4], [2, 4], [6, 8]];
export const TRACK_BARS = 8;
/** Chord positions per bar; 6/8 counts two dotted-quarter beats. */
export const cellsPerBar = (ts: TrackTs) => (ts[1] === 8 ? ts[0] / 3 : Math.min(4, ts[0]));
export const sameTs = (a: readonly number[], b: TrackTs) => a[0] === b[0] && a[1] === b[1];
/** Discs a style offers: all when bass is off, only the chord-track metre when bass is on. */
export const visibleDiscs = (discs: readonly { ts: readonly number[] }[], bass: boolean, ts: TrackTs) =>
  discs.flatMap((d, i) => (!bass || sameTs(d.ts, ts) ? [i] : []));
const C = (letter: number, attr: number, acc = 0): Chord => ({ letter, acc, attr });
// Demo progression in A minor (Am9 Dm7 G7 Cmaj7 | Fmaj7 Em7 E7 Am9) for the first visual check.
export const DEMO_TRACK: (Chord | null)[][] = [
  [C(5, 20)], [C(1, 5)], [C(4, 6)], [C(0, 4)], [C(3, 4)], [C(2, 5), null, C(2, 6)], [C(5, 20)], [],
].map(b => Array.from({ length: 4 }, (_, i) => b[i] ?? null));

/** Only chord-track editing depends on the guitar mode; accompaniment stays independent. */
export const canEditChordTrack = (connected: boolean, mode: number | null) => !connected || mode === 0;

export type ChordSection = 'verse' | 'chorus' | 'bridge';
export type SectionChords = { bars: (Chord | null)[][]; length: 4 | 8 };
export type ChordPages = Record<ChordSection, SectionChords>;
export const createChordPages = (): ChordPages => Object.fromEntries(['verse','chorus','bridge'].map(k => [k, { bars: DEMO_TRACK.map(b => [...b]), length: 8 }])) as ChordPages;

/** Shared mode reads verse without overwriting independently edited pages. */
export const chordPageFor = (pages: ChordPages, section: ChordSection, segmented: boolean) => pages[segmented ? section : 'verse'];

/** Accompaniment scale roots in display spelling; flat keys spell transposed chords with flats. */
export const SCALE_ROOTS = ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B'] as const;
export const flatKey = (root: number) => [1, 3, 5, 8, 10].includes(((root % 12) + 12) % 12);
export type TrackScale = { root: number; scale: number };
export const DEFAULT_SCALE: TrackScale = { root: 9, scale: 2 };
/** Root change moves every written chord by the same semitones, keeping attributes and empty cells. */
export const transposePages = (pages: ChordPages, delta: number, flats: boolean): ChordPages =>
  Object.fromEntries(Object.entries(pages).map(([k, p]) => [k, { ...p, bars: p.bars.map(b => b.map(c => c ? transposeChord(c, delta, flats) : null)) }])) as ChordPages;
