/**
 * Rhythm data of the creation editor: the technique model and timing of the firmware-verified pattern editor
 * (AerobandStrummer), the 480-PPQ txt interchange format and the note events a draft section turns into.
 * Pure functions: nothing here plays or sends.
 */
import {
  ARP_CODE, BASS_LANE, BASS_PITCH_LANE, BASS_ROOT, BASS_VEL_LANE, DEFAULT_VELOCITY, DRUM_LANES, FRET_LANES, FRET_ROWS, FRET_VELOCITY, STRING_NOTES,
  bassVelocity, clampFretVel, fretMuteAt, fretStepAt, normalizeFretStep, stepsPerBar, type Cell, type FretStep, type Meter, type TrackId,
} from './creation';

export const PPQ = 480;
/** One sixteenth-note step. */
export const STEP_TICKS = PPQ / 4;
/** A written drum or bass note ends this many ticks before the next step. */
const NOTE_TAIL = 10;
/** Written technique duration; audition ignores this for open strings and releases effects normally. */
export const NOTE_LEN_TICKS = PPQ / 8;

/** Protocol names of the editable techniques, by note number. */
export const FRET_TECH: Readonly<Record<number, string>> = {
  0: 'DN_STRUM', 1: 'DN_STROKE', 2: 'UP_STRUM', 3: 'UP_STROKE', 4: 'PL6', 5: 'PL5', 6: 'SPRESS', 7: 'PL4',
  8: 'ASTROKE', 9: 'PL3', 11: 'PL2', 12: 'PL1', 13: 'HIT_OPEN', 15: 'HIT_MUTE',
};
/** Pick noise: never edited, one is added under every open down or up strum (notes 0 and 2), nothing else. */
export const PICK_NOISE_NOTE = 18;
const OPEN_STRUMS: ReadonlySet<number> = new Set([0, 2]);
/** Pick noise sits at 80% of its strum. */
export const pickNoiseVelocity = (strum: number) => Math.max(1, Math.min(127, Math.round(strum * 0.8)));
/** Mute bar: note 10 is held under a run of muted steps and released just before the run ends; techniques inside start slightly late so the mute lands first. */
export const MUTE_NOTE = 10;
export const MUTE_VELOCITY = 100;
export const MUTE_EARLY_TICKS = 10;
export const MUTE_DELAY_TICKS = 5;
/** Arpeggio strings follow each other by this gap, humanised by the jitter on playback. */
export const ARP_GAP_MS = 14;
export const ARP_JITTER_MS = 3;

export type RhythmVoice = 'fret' | 'pick' | 'mute' | 'drum' | 'bass';
/** `gap` counts the arpeggio strings sounded before this one: playback delays it by that many gaps. */
export type RhythmEvent = { voice: RhythmVoice; note: number; tick: number; duration: number; velocity: number; gap?: number };

/** Strings of an arpeggio in the order they sound: 6 → 1 going down, 1 → 6 going up. */
export function arpOrder(step: FretStep): { note: number; velocity: number }[] {
  const out: { note: number; velocity: number }[] = [];
  for (let j = 0; j < 6; j++) {
    const k = step.up ? 5 - j : j, v = step.arp?.[k] ?? 0;
    if (v > 0) out.push({ note: STRING_NOTES[k] ?? 0, velocity: v });
  }
  return out;
}

/** Every note one section of a track produces, in time order, pick noise and mute bar included. */
export function sectionEvents(track: TrackId, cell: Cell | undefined, steps: number): RhythmEvent[] {
  const out: RhythmEvent[] = [];
  if (!cell) return out;
  const hits = (lane: string, each: (step: number, value: number) => void) => (cell[lane] ?? []).forEach((v, i) => { if (v > 0 && i < steps) each(i, v); });
  const vel = (v: number) => Math.max(1, Math.min(127, Math.round(v)));
  if (track === 'rhythm') {
    for (const lane of DRUM_LANES) hits(lane.id, (i, v) => out.push({ voice: 'drum', note: lane.note, tick: i * STEP_TICKS, duration: STEP_TICKS - NOTE_TAIL, velocity: vel(v) }));
    hits(BASS_LANE.id, (i, len) => out.push({
      voice: 'bass', note: cell[BASS_PITCH_LANE]?.[i] || BASS_ROOT, tick: i * STEP_TICKS, duration: Math.min(len, steps - i) * STEP_TICKS - NOTE_TAIL,
      velocity: bassVelocity(cell[BASS_VEL_LANE]?.[i] || DEFAULT_VELOCITY),
    }));
  } else {
    for (let i = 0; i < steps; i++) {
      const muted = fretMuteAt(cell, i);
      if (muted && (i === 0 || !fretMuteAt(cell, i - 1))) {
        let end = i; while (end + 1 < steps && fretMuteAt(cell, end + 1)) end++;
        out.push({ voice: 'mute', note: MUTE_NOTE, tick: i * STEP_TICKS, duration: (end + 1 - i) * STEP_TICKS - MUTE_EARLY_TICKS, velocity: MUTE_VELOCITY });
      }
      const step = fretStepAt(cell, i);
      if (!step) continue;
      const tick = i * STEP_TICKS + (muted ? MUTE_DELAY_TICKS : 0);
      if (step.note === ARP_CODE) { arpOrder(step).forEach((s, gap) => out.push({ voice: 'fret', note: s.note, tick, duration: NOTE_LEN_TICKS, velocity: s.velocity, gap })); continue; }
      out.push({ voice: 'fret', note: step.note, tick, duration: NOTE_LEN_TICKS, velocity: step.vel });
      if (OPEN_STRUMS.has(step.note)) out.push({ voice: 'pick', note: PICK_NOISE_NOTE, tick, duration: NOTE_LEN_TICKS, velocity: pickNoiseVelocity(step.vel) });
    }
  }
  return out.sort((a, b) => a.tick - b.tick);
}

/* ------------------------------ technique cells ------------------------------ */

/** Build a technique cell from one technique (or none) per step and an optional mute row. */
export function fretCell(steps: readonly (FretStep | null)[], mute: readonly number[] = []): Cell {
  const n = steps.length, zero = () => Array.from({ length: n }, () => 0);
  const cell: Cell = { [FRET_ROWS.note]: zero(), [FRET_ROWS.vel]: zero(), [FRET_ROWS.mute]: zero(), [FRET_ROWS.up]: zero() };
  for (const id of FRET_ROWS.arp) cell[id] = zero();
  steps.forEach((raw, i) => {
    if (mute[i]) cell[FRET_ROWS.mute]![i] = 1;
    if (!raw) return;
    const s = normalizeFretStep(raw);
    cell[FRET_ROWS.note]![i] = s.note + 1; cell[FRET_ROWS.vel]![i] = s.vel; cell[FRET_ROWS.up]![i] = s.up ? 1 : 0;
    FRET_ROWS.arp.forEach((id, k) => { cell[id]![i] = s.arp?.[k] ?? 0; });
  });
  return cell;
}

/* ------------------------------ txt interchange ------------------------------ */

export type RhythmTxt = { bpm: number; meter: Meter; steps: number; cell: Cell; skipped: number };
const noteOf = new Map(FRET_LANES.map(l => [FRET_TECH[l.note] ?? '', l.note]));
const STRING_SET: ReadonlySet<number> = new Set(STRING_NOTES);

/** Read a `{ A , B , C , D , E , F },` rhythm txt into a technique cell. Several string picks on one step become an arpeggio; unknown technique names are counted, not guessed. */
export function parseRhythmTxt(text: string): RhythmTxt {
  let bpm = 120, num = 4, den = 4, endTick = 0, skipped = 0;
  const notes: { note: number; velocity: number; tick: number }[] = [];
  for (const line of text.split(/\r?\n/)) {
    const f = line.match(/\{([^}]+)\}/)?.[1]?.split(',').map(x => x.trim());
    if (!f || f.length < 6) continue;
    const [kind, a, c, d, e, last] = f;
    if (kind === 'MIDI_PARAM' && a === 'SET_TEMPO') { const us = Number(last); if (us > 0) bpm = Math.round(60_000_000 / us); }
    else if (kind === 'MIDI_PARAM' && a === 'TIME_SIGNATURE') { const n = Number(c), m = Number(last); if (n > 0) num = n; if (m === 4 || m === 8) den = m; }
    else if (kind === 'RHY_MARKER') { const t = Number(last); if (t > endTick) endTick = t; }
    else if (kind === 'NOTES') {
      const note = noteOf.get(a ?? ''), tick = Number(e), velocity = Number(d);
      if (!Number.isFinite(tick)) continue;
      if (note === undefined) { skipped++; continue; }
      notes.push({ note, tick, velocity: clampFretVel(Number.isFinite(velocity) ? velocity : FRET_VELOCITY) });
      endTick = Math.max(endTick, tick + STEP_TICKS);
    }
  }
  const meter: Meter = [num, den], bar = stepsPerBar(meter);
  const steps = Math.max(1, Math.ceil(Math.ceil(endTick / STEP_TICKS) / bar)) * bar;
  const at: { note: number; velocity: number; tick: number }[][] = Array.from({ length: steps }, () => []);
  for (const n of notes) { const i = Math.round(n.tick / STEP_TICKS); if (i >= 0 && i < steps) at[i]!.push(n); }
  const out = at.map((group): FretStep | null => {
    if (!group.length) return null;
    const strings = group.filter(n => STRING_SET.has(n.note)).sort((x, y) => x.tick - y.tick);
    if (strings.length > 1) {
      const arp = STRING_NOTES.map(note => strings.find(n => n.note === note)?.velocity ?? 0);
      const first = STRING_NOTES.indexOf(strings[0]!.note as typeof STRING_NOTES[number]), last = STRING_NOTES.indexOf(strings[strings.length - 1]!.note as typeof STRING_NOTES[number]);
      return { note: ARP_CODE, vel: Math.max(...arp), arp, up: first > last };
    }
    const top = group.reduce((x, y) => y.velocity > x.velocity ? y : x);
    return { note: top.note, vel: top.velocity };
  });
  return { bpm, meter, steps, cell: out.some(Boolean) ? fretCell(out) : {}, skipped };
}

const pad = (v: string | number, w: number) => String(v).padEnd(w);
const row = (a: string, b: string, c: string | number, d: string | number, e: string | number, f: string | number) => `{${pad(a, 13)},${pad(b, 17)},${pad(c, 9)},${pad(d, 7)},${pad(e, 7)},${pad(f, 6)}},`;

/** Write a technique cell as rhythm txt: tempo, metre, a marker every half bar and one NOTES row per note. An arpeggio is written as its string picks one tick apart, in sounding order. Pick noise and the mute bar are not written. */
export function serializeRhythmTxt(doc: { bpm: number; meter: Meter; steps: number; cell: Cell | undefined }): string {
  const total = doc.steps * STEP_TICKS, half = stepsPerBar(doc.meter) / 2 * STEP_TICKS;
  const out = [
    row('RHY_MARKER', 'HALF_RHY', 'NONE', 'NONE', 0, Math.min(half, total)),
    row('MIDI_PARAM', 'SET_TEMPO', 'NONE', 'NONE', 0, Math.round(60_000_000 / Math.max(1, doc.bpm))),
    row('MIDI_PARAM', 'TIME_SIGNATURE', doc.meter[0], 'NONE', 0, doc.meter[1]),
  ];
  let marker = half;
  for (let i = 0; i < doc.steps; i++) {
    const tick = i * STEP_TICKS, end = Math.min(tick + STEP_TICKS - NOTE_TAIL, total - 1);
    for (; tick >= marker && marker < total; marker += half) out.push(row('RHY_MARKER', 'HALF_RHY', 'NONE', 'NONE', marker, Math.min(marker + half, total)));
    const step = fretStepAt(doc.cell, i);
    if (!step) continue;
    if (step.note === ARP_CODE) arpOrder(step).forEach((s, k) => out.push(row('NOTES', FRET_TECH[s.note] ?? '', 'RHYTHM', s.velocity, tick + k, end)));
    else out.push(row('NOTES', FRET_TECH[step.note] ?? '', 'RHYTHM', step.vel, tick, end));
  }
  out.push(row('RHY_MARKER', 'END', 'NONE', 'NONE', total, total));
  return out.join('\n') + '\n';
}

/** Re-bar a cell for another metre: every bar keeps the steps both metres share, so bar lines stay where they were. */
export function fitBars(cell: Cell, steps: number, from: number, to: number): { cell: Cell; steps: number } {
  if (from === to) return { cell, steps };
  const bars = Math.max(1, Math.ceil(steps / from)), keep = Math.min(from, to);
  const next: Cell = {};
  for (const [lane, src] of Object.entries(cell)) {
    const rowOut = Array.from({ length: bars * to }, () => 0);
    for (let b = 0; b < bars; b++) for (let i = 0; i < keep; i++) rowOut[b * to + i] = src[b * from + i] ?? 0;
    next[lane] = rowOut;
  }
  return { cell: next, steps: bars * to };
}
/** Repeat a cell until it fills `total` steps, then cut it there. */
export function tileCell(cell: Cell, steps: number, total: number): Cell {
  return Object.fromEntries(Object.entries(cell).map(([lane, src]) => [lane, Array.from({ length: total }, (_, i) => src[i % Math.max(1, steps)] ?? 0)]));
}

/** Audition chord of the reference project: a note on zero-based channel 15 (MIDI channel 16), 108 for the first slot, tapped for a thirty-second note. */
export const PREVIEW_CHORD = { channel: 15, velocity: 100, notes: [108, 110, 112, 113, 115, 117, 119] } as const;
