/**
 * Rhythm data of the creation editor, ported from the MIDI Muse pattern module: technique names, the 480-PPQ txt
 * interchange format and the note events a draft section turns into. Pure functions: nothing here plays or sends.
 */
import { BASS_LANE, BASS_VEL_LANE, DEFAULT_VELOCITY, DRUM_LANES, FRET_LANES, FRET_VELOCITY, bassVelocity, stepsPerBar, type Cell, type Meter, type TrackId } from './creation';

export const PPQ = 480;
/** One sixteenth-note step. */
export const STEP_TICKS = PPQ / 4;
/** A written note ends this many ticks before the next step. */
const NOTE_TAIL = 10;

/** Protocol names of the editable techniques, by note number. */
export const FRET_TECH: Readonly<Record<number, string>> = {
  0: 'DN_STRUM', 1: 'DN_STROKE', 2: 'UP_STRUM', 3: 'UP_STROKE', 4: 'PL6', 5: 'PL5', 6: 'SPRESS', 7: 'PL4',
  8: 'ASTROKE', 9: 'PL3', 11: 'PL2', 12: 'PL1', 13: 'HIT_OPEN', 15: 'HIT_MUTE',
};
/** Pick noise: never edited, one is added under every open down or up strum (notes 0 and 2), nothing else. */
export const PICK_NOISE_NOTE = 18;
const OPEN_STRUMS: ReadonlySet<number> = new Set([0, 2]);
/** Pick noise sits at 80% of its strum, minus 5, so it never crowds the strum. */
export const pickNoiseVelocity = (strum: number) => Math.max(1, Math.round(strum * 0.8) - 5);
/** Open strums and single-string picks ring on: they get no note-off. */
export const ONE_SHOT_NOTES: ReadonlySet<number> = new Set([0, 2, 4, 5, 7, 9, 11, 12]);
/** The drum-machine bass is written on the root of C; the guitar moves it to the chord being held. */
export const BASS_ROOT_NOTE = 48;

/** Pick-noise velocity per step of a technique cell, 0 where no open strum sounds: what the editor shows as its locked row. */
export function pickNoiseRow(cell: Cell | undefined, steps: number): number[] {
  return Array.from({ length: steps }, (_, i) => {
    const strum = Math.max(cell?.['f0']?.[i] ?? 0, cell?.['f2']?.[i] ?? 0);
    return strum > 0 ? pickNoiseVelocity(strum) : 0;
  });
}

export type RhythmVoice = 'fret' | 'pick' | 'drum' | 'bass';
/** `off` false means the note is one-shot: send no note-off, write it one tick long. */
export type RhythmEvent = { voice: RhythmVoice; note: number; tick: number; duration: number; velocity: number; off: boolean };

/** Every note one section of a track produces, in time order, pick noise included. */
export function sectionEvents(track: TrackId, cell: Cell | undefined, steps: number): RhythmEvent[] {
  const out: RhythmEvent[] = [];
  if (!cell) return out;
  const hits = (lane: string, each: (step: number, value: number) => void) => (cell[lane] ?? []).forEach((v, i) => { if (v > 0 && i < steps) each(i, v); });
  const vel = (v: number) => Math.max(1, Math.min(127, Math.round(v)));
  if (track === 'rhythm') {
    for (const lane of DRUM_LANES) hits(lane.id, (i, v) => out.push({ voice: 'drum', note: lane.note, tick: i * STEP_TICKS, duration: STEP_TICKS - NOTE_TAIL, velocity: vel(v), off: true }));
    hits(BASS_LANE.id, (i, len) => out.push({
      voice: 'bass', note: BASS_ROOT_NOTE, tick: i * STEP_TICKS, duration: Math.min(len, steps - i) * STEP_TICKS - NOTE_TAIL,
      velocity: bassVelocity(cell[BASS_VEL_LANE]?.[i] || DEFAULT_VELOCITY), off: true,
    }));
  } else {
    for (const lane of FRET_LANES) hits(lane.id, (i, v) => {
      const oneShot = ONE_SHOT_NOTES.has(lane.note), velocity = vel(v), tick = i * STEP_TICKS;
      out.push({ voice: 'fret', note: lane.note, tick, duration: oneShot ? 1 : Math.round(STEP_TICKS * 0.9), velocity, off: !oneShot });
      if (OPEN_STRUMS.has(lane.note)) out.push({ voice: 'pick', note: PICK_NOISE_NOTE, tick, duration: 1, velocity: pickNoiseVelocity(velocity), off: false });
    });
  }
  return out.sort((a, b) => a.tick - b.tick);
}

/* ------------------------------ txt interchange ------------------------------ */

export type RhythmTxt = { bpm: number; meter: Meter; steps: number; cell: Cell; skipped: number };
const laneOf = new Map(FRET_LANES.map(l => [FRET_TECH[l.note] ?? '', l.id]));

/** Read a `{ A , B , C , D , E , F },` rhythm txt into a technique cell. Unknown technique names are counted, not guessed. */
export function parseRhythmTxt(text: string): RhythmTxt {
  let bpm = 120, num = 4, den = 4, endTick = 0, skipped = 0;
  const notes: { lane: string; velocity: number; tick: number }[] = [];
  for (const line of text.split(/\r?\n/)) {
    const f = line.match(/\{([^}]+)\}/)?.[1]?.split(',').map(x => x.trim());
    if (!f || f.length < 6) continue;
    const [kind, a, c, d, e, last] = f;
    if (kind === 'MIDI_PARAM' && a === 'SET_TEMPO') { const us = Number(last); if (us > 0) bpm = Math.round(60_000_000 / us); }
    else if (kind === 'MIDI_PARAM' && a === 'TIME_SIGNATURE') { const n = Number(c), m = Number(last); if (n > 0) num = n; if (m === 4 || m === 8) den = m; }
    else if (kind === 'RHY_MARKER') { const t = Number(last); if (t > endTick) endTick = t; }
    else if (kind === 'NOTES') {
      const lane = laneOf.get(a ?? ''), tick = Number(e), velocity = Number(d);
      if (!Number.isFinite(tick)) continue;
      if (!lane) { skipped++; continue; }
      notes.push({ lane, tick, velocity: Number.isFinite(velocity) ? Math.max(1, Math.min(127, Math.round(velocity))) : FRET_VELOCITY });
      endTick = Math.max(endTick, tick + STEP_TICKS);
    }
  }
  const meter: Meter = [num, den], bar = stepsPerBar(meter);
  const steps = Math.max(1, Math.ceil(Math.ceil(endTick / STEP_TICKS) / bar)) * bar;
  const cell: Cell = {};
  for (const n of notes) {
    const i = Math.round(n.tick / STEP_TICKS);
    if (i < 0 || i >= steps) continue;
    const row = cell[n.lane] ??= Array.from({ length: steps }, () => 0);
    row[i] = Math.max(row[i] ?? 0, n.velocity);
  }
  return { bpm, meter, steps, cell, skipped };
}

const pad = (v: string | number, w: number) => String(v).padEnd(w);
const row = (a: string, b: string, c: string | number, d: string | number, e: string | number, f: string | number) => `{${pad(a, 13)},${pad(b, 17)},${pad(c, 9)},${pad(d, 7)},${pad(e, 7)},${pad(f, 6)}},`;

/** Write a technique cell as rhythm txt: tempo, metre, a marker every half bar and one NOTES row per hit. Pick noise is not written. */
export function serializeRhythmTxt(doc: { bpm: number; meter: Meter; steps: number; cell: Cell | undefined }): string {
  const total = doc.steps * STEP_TICKS, half = stepsPerBar(doc.meter) / 2 * STEP_TICKS;
  const out = [
    row('RHY_MARKER', 'HALF_RHY', 'NONE', 'NONE', 0, Math.min(half, total)),
    row('MIDI_PARAM', 'SET_TEMPO', 'NONE', 'NONE', 0, Math.round(60_000_000 / Math.max(1, doc.bpm))),
    row('MIDI_PARAM', 'TIME_SIGNATURE', doc.meter[0], 'NONE', 0, doc.meter[1]),
  ];
  let marker = half;
  for (let i = 0; i < doc.steps; i++) {
    const tick = i * STEP_TICKS;
    for (; tick >= marker && marker < total; marker += half) out.push(row('RHY_MARKER', 'HALF_RHY', 'NONE', 'NONE', marker, Math.min(marker + half, total)));
    for (const lane of FRET_LANES) {
      const v = doc.cell?.[lane.id]?.[i] ?? 0;
      if (v > 0) out.push(row('NOTES', FRET_TECH[lane.note] ?? '', 'RHYTHM', v, tick, Math.min(tick + STEP_TICKS - NOTE_TAIL, total - 1)));
    }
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

/** Audition chord of the reference project: a note on zero-based channel 15 (MIDI channel 16), 108 for the first slot. */
export const PREVIEW_CHORD = { channel: 15, velocity: 100, notes: [108, 110, 112, 113, 115, 117, 119] } as const;
