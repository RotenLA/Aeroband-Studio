import type { DiscSection } from './drumPlayback';
/** Ticks of silence left before the next unrelated bass note. */
export const BASS_RELEASE_GAP = 10;
const PPQ = 480;
export type BassPhrasing = { gesture: boolean[]; group: number[]; duration: number[] };
const cache = new WeakMap<DiscSection, BassPhrasing>();
/**
 * The bass voice is monophonic: a note still held when an unrelated note starts turns that
 * start into a legato join and its attack is lost. Only members of one slide/legato gesture
 * may overlap; every other note is released shortly before the next onset, including the
 * first note of the next loop pass. Onsets, pitches and velocities are never changed.
 */
export function bassPhrasing(sec: DiscSection): BassPhrasing {
  const known = cache.get(sec); if (known) return known;
  const notes = sec.notes, length = Math.round(sec.beats * PPQ);
  const anchorOf = (n: DiscSection['notes'][number]) => n[5] ?? n[0];
  const onsets = new Map<number, Set<number>>();
  for (const n of notes) { const a = anchorOf(n); const set = onsets.get(a) ?? new Set<number>(); set.add(n[0]); onsets.set(a, set); }
  const gesture = notes.map(n => (n[4] ?? n[1]) !== n[1] || anchorOf(n) !== n[0] || (onsets.get(anchorOf(n))?.size ?? 0) > 1);
  // Gesture members share their anchor tick; every other note is a group of its own.
  const group = notes.map((n, i) => gesture[i] ? anchorOf(n) : -1 - i);
  const duration = notes.map((n, i) => {
    const own = n[3] ?? .12 * PPQ;
    let next = Infinity, wrap = Infinity;
    for (let j = 0; j < notes.length; j++) {
      const m = notes[j]; if (!m || group[j] === group[i]) continue;
      if (m[0] > n[0]) next = Math.min(next, m[0]);
      wrap = Math.min(wrap, m[0] + length);
    }
    const room = Math.min(next, wrap) - n[0];
    if (!Number.isFinite(room)) return own;
    return Math.min(own, room > 2 * BASS_RELEASE_GAP ? room - BASS_RELEASE_GAP : Math.max(1, Math.floor(room / 2)));
  });
  const result = { gesture, group, duration };
  cache.set(sec, result);
  return result;
}
