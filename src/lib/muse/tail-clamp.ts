// Final gate: nothing may sound at or beyond the phrase end.
//
// A note-off (or pedal event) that lands exactly on the closing bar line makes
// hosts display the loop as one bar longer, and anything past that line never
// receives its note-off at all — the note hangs when the loop wraps.

import type { NoteEvent, PedalEvent } from "./writer";

export interface TailClampOptions {
  lengthTicks: number;
  /** ticks kept free before the closing bar line (default 15) */
  tailGap?: number;
  /** shortest note worth keeping (default 24) */
  minDuration?: number;
  /** append a pedal-up before the phrase end (default true) */
  finalLift?: boolean;
}

/** Trim notes so every note-off lands strictly before the phrase end. */
export function clampToLength(notes: NoteEvent[], opts: TailClampOptions): NoteEvent[] {
  const { lengthTicks, tailGap = 15, minDuration = 24 } = opts;
  if (lengthTicks <= 0) return notes;
  const limit = lengthTicks - tailGap;

  const kept: NoteEvent[] = [];
  for (const n of notes) {
    const start = Math.max(0, Math.round(n.start));
    if (start >= limit) continue; // no room left for a sounding note
    const end = Math.min(start + n.duration, limit);
    const duration = Math.round(end - start);
    if (duration < Math.min(minDuration, limit - start)) continue;
    n.start = start;
    n.duration = Math.max(1, duration);
    kept.push(n);
  }

  notes.length = 0;
  notes.push(...kept);
  notes.sort((a, b) => a.start - b.start || a.pitch - b.pitch);
  return notes;
}

/** Keep pedal events inside the phrase and guarantee a final lift. */
export function clampPedals(pedals: PedalEvent[], opts: TailClampOptions): PedalEvent[] {
  const { lengthTicks, tailGap = 15, finalLift = true } = opts;
  if (lengthTicks <= 0 || pedals.length === 0) return pedals;
  const limit = lengthTicks - tailGap;

  const kept = pedals
    .filter((p) => p.tick < limit)
    .map((p) => ({ tick: Math.max(0, Math.round(p.tick)), value: p.value }));
  if (finalLift) kept.push({ tick: Math.max(0, limit), value: 0 });
  kept.sort((a, b) => a.tick - b.tick || a.value - b.value);

  pedals.length = 0;
  pedals.push(...kept);
  return pedals;
}
