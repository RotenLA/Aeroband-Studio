// Shared humanization pass.
//
// The generators lay out notes on a weight-driven grid, which is musically
// correct but makes fast repeated notes sound copy-pasted. This module runs
// AFTER the notes exist and adds the things a real player does without
// thinking:
//
//   1. repeated-note chains get an alternating strong/weak cycle
//   2. long chains decay (you stop digging in after the third hit)
//   3. alternating fingers/hands are never perfectly even
//   4. a slow phrase swell rides on top of everything
//   5. velocity is coupled to attack time and note length
//
// Everything is deterministic (driven by the caller's Rng) and every timing
// offset is POSITIVE only, matching the project-wide convention.

import type { Rng } from "./rng";
import type { NoteEvent } from "./writer";
import { VELOCITY_MAX, VELOCITY_MIN } from "./taxonomy";

/** Per-style humanization depth: how far from the grid we allow things to drift. */
export function humanizeDepth(styleId: string): number {
  switch (styleId) {
    case "edm":
      return 0.25; // machine feel is the point
    case "pop":
      return 0.7;
    case "rock":
      return 0.8;
    case "folk":
      return 0.85;
    case "world":
      return 0.9;
    case "blues":
      return 1;
    case "jazz":
      return 1.05;
    case "funk":
      return 1.1;
    default:
      return 0.8;
  }
}

export interface HumanizeOptions {
  /** 0..1.1, see humanizeDepth(). */
  depth: number;
  /** Total phrase length in ticks (used for the swell + clamping). */
  lengthTicks: number;
  /** One bar in ticks (swell period is 1-2 bars). */
  barTicks: number;
  /** Two notes of the same pitch are one "chain" when closer than this. */
  chainGapTicks: number;
  /** Max extra POSITIVE attack delay for the softest notes. 0 disables. */
  maxShiftTicks?: number;
  /** "off" = never move, "solo" = only notes alone on their tick, "all". */
  timing?: "off" | "solo" | "all";
  /** How much note length follows velocity (0 = fixed lengths). */
  durationCouple?: number;
  /** Chance a weak chain note is clipped short (pumping / staccato feel). */
  clipProb?: number;
  /** Notes for which nothing may change (key switches, noise layers, ...). */
  protect?: (note: NoteEvent) => boolean;
  /** Amplitude of the 1-2 bar phrase swell, in velocity steps. */
  swell?: number;
}

function clampVel(v: number): number {
  return Math.max(VELOCITY_MIN, Math.min(VELOCITY_MAX, Math.round(v)));
}

/**
 * Mutates `notes` in place and returns it.
 * Safe to call on any generator output; it never adds or removes notes.
 */
export function humanizeNotes(notes: NoteEvent[], rng: Rng, opts: HumanizeOptions): NoteEvent[] {
  const depth = Math.max(0, opts.depth);
  if (depth <= 0 || notes.length === 0) return notes;

  const timing = opts.timing ?? "off";
  const maxShift = opts.maxShiftTicks ?? 0;
  const durCouple = opts.durationCouple ?? 0;
  const clipProb = (opts.clipProb ?? 0) * depth;
  const swellAmp = (opts.swell ?? 6) * depth;
  const protect = opts.protect ?? (() => false);

  // how many notes share each start tick (chords must not be torn apart)
  const tickCount = new Map<number, number>();
  for (const n of notes) tickCount.set(n.start, (tickCount.get(n.start) ?? 0) + 1);

  // ---------------------------------------------------------- phrase swell
  const swellBars = rng.bool(0.5) ? 1 : 2;
  const swellPeriod = Math.max(1, opts.barTicks * swellBars);
  const swellPhase = rng.float(0, Math.PI * 2);
  const swellAt = (tick: number) => Math.sin((tick / swellPeriod) * Math.PI * 2 + swellPhase) * swellAmp;

  // ------------------------------------------------- alternating-hand bias
  // One hand/finger is always a touch heavier than the other.
  const handBias = rng.float(1.5, 3.2) * depth * (rng.bool(0.5) ? 1 : -1);

  // ------------------------------------------------- repeated-note chains
  const byPitch = new Map<number, NoteEvent[]>();
  for (const n of notes) {
    if (protect(n)) continue;
    const list = byPitch.get(n.pitch);
    if (list) list.push(n);
    else byPitch.set(n.pitch, [n]);
  }

  // chainIndex: position of the note inside its repeated run (-1 = not in a run)
  const chainIndex = new Map<NoteEvent, number>();
  for (const list of byPitch.values()) {
    list.sort((a, b) => a.start - b.start);
    let runStart = 0;
    for (let i = 1; i <= list.length; i++) {
      const broken = i === list.length || list[i]!.start - list[i - 1]!.start > opts.chainGapTicks;
      if (!broken) continue;
      const runLen = i - runStart;
      if (runLen >= 2) {
        for (let j = 0; j < runLen; j++) chainIndex.set(list[runStart + j]!, j);
      }
      runStart = i;
    }
  }

  // 4-step accent cycle: strong - weak - medium - weak
  const CYCLE = [1, -0.85, 0.45, -1];
  const cycleAmp = 4 + 6 * Math.min(1, depth);

  // -------------------------------------------------------------- apply it
  let globalIndex = 0;
  for (const n of notes) {
    if (protect(n)) {
      globalIndex++;
      continue;
    }
    const base = n.velocity;
    let vel = base;

    const ci = chainIndex.get(n);
    if (ci !== undefined) {
      vel += CYCLE[ci % CYCLE.length]! * cycleAmp;
      // running out of steam after the first couple of hits
      if (ci >= 2) vel -= Math.min(9, 1.6 * depth * (ci - 1));
      // finger/hand alternation inside the run
      vel += ci % 2 === 0 ? handBias : -handBias;
    } else {
      vel += (globalIndex % 2 === 0 ? handBias : -handBias) * 0.5;
    }

    vel += swellAt(n.start);
    vel += rng.float(-2, 2) * depth;
    n.velocity = clampVel(vel);

    // ------------------------------------------------ velocity -> attack
    const norm = Math.max(0, Math.min(1, (n.velocity - VELOCITY_MIN) / (VELOCITY_MAX - VELOCITY_MIN)));
    const canMove =
      timing === "all" || (timing === "solo" && (tickCount.get(n.start) ?? 1) === 1);
    if (canMove && maxShift > 0) {
      // soft notes land a hair late, accents stay tight — positive offsets only
      const shift = Math.round(maxShift * depth * (1 - norm) * rng.float(0.4, 1));
      if (shift > 0) {
        const room = opts.lengthTicks - n.start - n.duration - 2;
        n.start += Math.max(0, Math.min(shift, room));
      }
    }

    // ------------------------------------------------ velocity -> length
    if (durCouple > 0) {
      let factor = 1 + durCouple * depth * (norm - 0.5) * 2;
      if (ci !== undefined && ci % 2 === 1 && clipProb > 0 && rng.bool(clipProb)) {
        factor *= rng.float(0.45, 0.62); // clipped weak note = pumping groove
      }
      n.duration = Math.max(18, Math.min(n.duration * factor, opts.lengthTicks - n.start - 2));
    }

    globalIndex++;
  }

  notes.sort((a, b) => a.start - b.start || a.pitch - b.pitch);
  return notes;
}

/**
 * Removes same-pitch overlaps: a note that is still sounding when the next
 * note of the SAME pitch starts gets its tail trimmed, so the new note-on is
 * never killed by the old note-off. Chords (different pitches on the same
 * tick) are untouched.
 *
 * @param minGap  silence enforced between the two notes, in ticks
 * @param minDuration  trimmed notes shorter than this are dropped (drop=true)
 *                     or clamped to it (drop=false)
 */
export function fixOverlaps(
  notes: NoteEvent[],
  minGap = 12,
  minDuration = 15,
  drop = true,
): NoteEvent[] {
  if (notes.length < 2) return notes;

  // dropping a note can expose a new overlap between its neighbours, so the
  // pass repeats until nothing else has to be removed
  for (let pass = 0; pass < 6; pass++) {
    notes.sort((a, b) => a.start - b.start || a.pitch - b.pitch);

    const byPitch = new Map<number, NoteEvent[]>();
    for (const n of notes) {
      const list = byPitch.get(n.pitch);
      if (list) list.push(n);
      else byPitch.set(n.pitch, [n]);
    }

    const dead = new Set<NoteEvent>();
    for (const list of byPitch.values()) {
      for (let i = 0; i < list.length - 1; i++) {
        const cur = list[i]!;
        if (dead.has(cur)) continue;
        let next: NoteEvent | undefined;
        for (let j = i + 1; j < list.length; j++) {
          if (!dead.has(list[j]!)) {
            next = list[j]!;
            break;
          }
        }
        if (!next) break;
        if (next.start <= cur.start) {
          // exact duplicate attack: keep the louder one
          dead.add(cur.velocity >= next.velocity ? next : cur);
          continue;
        }
        const limit = next.start - minGap;
        if (cur.start + cur.duration <= limit) continue;
        const trimmed = limit - cur.start;
        if (trimmed < minDuration) {
          if (drop) dead.add(cur);
          else cur.duration = Math.max(1, next.start - cur.start - 1);
        } else {
          cur.duration = trimmed;
        }
      }
    }

    if (dead.size === 0) break;
    const kept = notes.filter((n) => !dead.has(n));
    notes.length = 0;
    notes.push(...kept);
  }
  return notes;
}

/**
 * Caps how many ONSETS (distinct start ticks) a bar may contain. Probabilistic
 * generation occasionally stacks ornament after ornament and produces a bar
 * that is far denser than the tempo tier intends; this prunes the weakest
 * off-beat onsets until the bar is back inside the budget.
 *
 * Chords are one onset and are removed as a unit. On-beat onsets are never
 * removed, so the rhythmic skeleton always survives.
 */
export function capDensity(
  notes: NoteEvent[],
  opts: {
    barTicks: number;
    beatTicks: number;
    maxOnsetsPerBar: number;
    /** notes that may never be removed (key switches, noise layers, ...) */
    protect?: (note: NoteEvent) => boolean;
  },
): NoteEvent[] {
  const { barTicks, beatTicks, maxOnsetsPerBar } = opts;
  if (notes.length === 0 || barTicks <= 0 || maxOnsetsPerBar <= 0) return notes;
  const protect = opts.protect ?? (() => false);

  // group notes by bar, then by onset tick
  const bars = new Map<number, Map<number, NoteEvent[]>>();
  for (const n of notes) {
    const bar = Math.floor(n.start / barTicks);
    let onsets = bars.get(bar);
    if (!onsets) {
      onsets = new Map();
      bars.set(bar, onsets);
    }
    const list = onsets.get(n.start);
    if (list) list.push(n);
    else onsets.set(n.start, [n]);
  }

  const dead = new Set<NoteEvent>();
  const beatTol = Math.max(6, Math.round(beatTicks * 0.08));

  for (const onsets of bars.values()) {
    if (onsets.size <= maxOnsetsPerBar) continue;

    const candidates = [...onsets.entries()]
      .map(([tick, group]) => {
        const posInBeat = ((tick % barTicks) % beatTicks + beatTicks) % beatTicks;
        const onBeat = posInBeat <= beatTol || beatTicks - posInBeat <= beatTol;
        const peak = group.reduce((m, n) => Math.max(m, n.velocity), 0);
        return { tick, group, onBeat, peak, locked: onBeat || group.some(protect) };
      })
      .filter((c) => !c.locked)
      // weakest first; ties broken by later position so downbeats stay put
      .sort((a, b) => a.peak - b.peak || b.tick - a.tick);

    let over = onsets.size - maxOnsetsPerBar;
    for (const c of candidates) {
      if (over <= 0) break;
      for (const n of c.group) dead.add(n);
      over--;
    }
  }

  if (dead.size === 0) return notes;
  const kept = notes.filter((n) => !dead.has(n));
  notes.length = 0;
  notes.push(...kept);
  return notes;
}


