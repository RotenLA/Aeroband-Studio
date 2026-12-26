/**
 * Generation for the creation window. Material first: a drum machine section is cut from the curated discs (drums and
 * their paired bass line, moved from the root of A to the root of C); where the style has no disc in the chosen metre,
 * the reference generators (src/lib/muse) write it. Technique tracks come from the built-in pattern library.
 * Pure functions: a draft goes in, a new draft comes out.
 */
import discData from '@/data/drumDiscs.json';
import bassData from '@/data/bassTracks.json';
import presetData from '@/data/fretPresets.json';
import {
  ARP_CODE, BASS_LANE, BASS_PITCH_LANE, BASS_VEL_LANE, FRET_ROWS, SECTIONS, bassVelocity, draftSteps, drumLaneFor, replaceCell, stepsPerBar, sustainVelocity,
  type Cell, type Draft, type FretStep, type Meter, type SectionId, type TrackId,
} from './creation';
import { STEP_TICKS, fretCell, tileCell } from './creationRhythm';
import { drumPlan, generateDrumTrack, type DrumSpec } from './muse/drums';
import { drumBassSeed, generateDrumBass } from './muse/drum-bass';
import { TEMPO_BANDS } from './muse/taxonomy';

type SourceSection = { beats: number; notes: number[][] };
type Disc = { name: string; ts: number[]; feel: string; sections: Record<string, SourceSection> };
type BassTrack = { sections: Record<string, SourceSection> } | undefined;
const STYLES = (discData as unknown as { styles: { discs: Disc[] }[] }).styles;
const BASS = bassData as unknown as BassTrack[][];
/** Disc bass lines are normalised to the root of A; the guitar's drum-machine bass is written on the root of C. */
export const A_TO_C = 3;
/** Reference-generator style for each vinyl style (流行 摇滚 民谣 爵士 布鲁斯 融合 放克 拉丁 波萨诺瓦 电子). */
const MUSE_STYLE = ['pop', 'rock', 'folk', 'jazz', 'blues', 'funk', 'funk', 'world', 'world', 'edm'] as const;
const MUSE_SECTION: Readonly<Record<string, SectionId>> = { introA: 'introA', introB: 'introB', main: 'verse', bridge: 'bridge', fill: 'fill', chorus: 'chorus', outro: 'outro' };
const LOOPS: ReadonlySet<SectionId> = new Set(['verse', 'chorus', 'bridge']);

/** Discs of a style in the chosen metre, straight feel first because the editor grid is sixteenth notes. */
export function rhythmMaterial(style: number, meter: Meter): { disc: Disc; bass: BassTrack }[] {
  const all = (STYLES[style]?.discs ?? []).map((disc, i) => ({ disc, bass: BASS[style]?.[i] })).filter(x => x.disc.ts[0] === meter[0] && x.disc.ts[1] === meter[1]);
  return [...all.filter(x => x.disc.feel === 'straight'), ...all.filter(x => x.disc.feel !== 'straight')];
}

const zero = (n: number) => Array.from({ length: n }, () => 0);
/** Snap source ticks to sixteenth steps; a hit pushed just before the end belongs to the next downbeat, which is step 0 of a loop. */
function snap(tick: number, steps: number, loop: boolean): number | null {
  const i = Math.round(tick / STEP_TICKS);
  if (i < 0) return null;
  if (i < steps) return i;
  return loop && i === steps ? 0 : null;
}
function addDrums(cell: Cell, steps: number, loop: boolean, notes: readonly { tick: number; note: number; velocity: number }[]) {
  for (const n of notes) {
    const lane = drumLaneFor(n.note), i = snap(n.tick, steps, loop);
    if (!lane || i === null) continue;
    const row = cell[lane] ??= zero(steps);
    row[i] = Math.max(row[i] ?? 0, Math.max(1, Math.min(127, Math.round(n.velocity))));
  }
}
function addBass(cell: Cell, steps: number, loop: boolean, notes: readonly { tick: number; note: number; velocity: number; duration: number }[]) {
  const len = zero(steps), vel = zero(steps), pitch = zero(steps);
  const hits = notes.map(n => ({ i: snap(n.tick, steps, loop), n })).filter((x): x is { i: number; n: typeof notes[number] } => x.i !== null).sort((a, b) => a.i - b.i);
  hits.forEach(({ i, n }, k) => {
    if (len[i]) return;
    const next = hits.slice(k + 1).find(h => h.i > i)?.i ?? steps;
    len[i] = Math.max(1, Math.min(Math.round(n.duration / STEP_TICKS), next - i, steps - i));
    vel[i] = n.velocity; pitch[i] = n.note;
  });
  if (hits.length) { cell[BASS_LANE.id] = len; cell[BASS_VEL_LANE] = vel; cell[BASS_PITCH_LANE] = pitch; }
}
function materialCell(src: { disc: Disc; bass: BassTrack }, section: SectionId, total: number): Cell | null {
  const drums = src.disc.sections[section];
  if (!drums) return null;
  const steps = Math.max(1, Math.round(drums.beats * 4)), loop = LOOPS.has(section), cell: Cell = {};
  addDrums(cell, steps, loop, drums.notes.map(n => ({ tick: n[0] ?? 0, note: n[1] ?? 0, velocity: n[2] ?? 0 })));
  const bass = src.bass?.sections[section];
  if (bass) addBass(cell, steps, loop, bass.notes.map(n => ({ tick: n[0] ?? 0, note: (n[1] ?? 0) + A_TO_C, velocity: bassVelocity(n[2] ?? 0), duration: n[3] ?? STEP_TICKS })));
  return tileCell(cell, steps, total);
}
/** Reference generators: one seeded arrangement gives every section of a drum machine, bass included. */
function museCells(draft: Draft, seed: number): Partial<Record<SectionId, { cell: Cell; steps: number }>> {
  const band = TEMPO_BANDS.find(t => draft.bpm >= t.min && draft.bpm <= t.max) ?? (draft.bpm < 100 ? TEMPO_BANDS[0] : TEMPO_BANDS[TEMPO_BANDS.length - 1]);
  const styleId = MUSE_STYLE[draft.style] ?? 'pop', timeSigId = `${draft.meter[0]}${draft.meter[1]}`;
  const spec: DrumSpec = { styleId, tempoId: band?.id ?? 2, timeSigId, index: 1, seed: (seed * 2654435761 + 0x5eed) >>> 0, bpmOverride: draft.bpm };
  const plan = drumPlan(spec), drums = generateDrumTrack(spec);
  const bass = generateDrumBass({ styleId, seed: drumBassSeed(spec.seed), plan, timeSigId, drumNotes: drums.notes });
  const out: Partial<Record<SectionId, { cell: Cell; steps: number }>> = {};
  for (const s of plan.sections) {
    const id = MUSE_SECTION[s.id];
    if (!id) continue;
    const steps = Math.max(1, Math.round(s.ticks / STEP_TICKS)), loop = LOOPS.has(id), cell: Cell = {};
    const inside = <T extends { start: number }>(list: readonly T[]) => list.filter(n => n.start >= s.startTick - STEP_TICKS / 2 && n.start < s.startTick + s.ticks - STEP_TICKS / 2);
    addDrums(cell, steps, loop, inside(drums.notes).map(n => ({ tick: n.start - s.startTick, note: n.pitch, velocity: n.velocity })));
    addBass(cell, steps, loop, inside(bass.notes).map(n => ({ tick: n.start - s.startTick, note: n.pitch, velocity: sustainVelocity(n.velocity), duration: n.duration })));
    out[id] = { cell, steps };
  }
  return out;
}

export type Generated = { draft: Draft; source: string; material: boolean };
/** Sections a generate action fills: all of them, or the one that is open. */
export const ALL_SECTIONS: readonly SectionId[] = SECTIONS.map(s => s.id);

/** Drum machine (drums + bass). `variant` walks the material discs first and then the generator's seeds, so repeated presses give new takes. */
export function generateRhythm(draft: Draft, sections: readonly SectionId[], variant: number): Generated {
  const material = rhythmMaterial(draft.style, draft.meter), v = Math.max(0, Math.floor(variant));
  const src = material[v];
  let next = draft;
  if (src) {
    for (const id of sections) { const cell = materialCell(src, id, draftSteps(draft, id)); if (cell) next = replaceCell(next, 'rhythm', id, cell); }
    return { draft: next, source: src.disc.name, material: true };
  }
  const cells = museCells(draft, v - material.length);
  for (const id of sections) { const g = cells[id]; if (g) next = replaceCell(next, 'rhythm', id, tileCell(g.cell, g.steps, draftSteps(draft, id))); }
  return { draft: next, source: '', material: false };
}

/* ------------------------------ technique tracks ------------------------------ */

type Preset = { n: string; en: string; c: string; ts: number[]; b: number; spb: number; bpm: number; s: (0 | [number, number] | [number, number, number[], number])[]; m: number[] };
export const FRET_PRESETS = presetData as unknown as Preset[];
const presetSteps = (p: Preset): (FretStep | null)[] => p.s.map(x => !x ? null : x[0] === ARP_CODE ? { note: ARP_CODE, vel: x[1], arp: (x[2] ?? []).slice(0, 6), up: !!x[3] } : { note: x[0], vel: x[1] });
const presetDensity = (p: Preset) => p.s.filter(Boolean).length / Math.max(1, p.s.length);
/** Strummed patterns suit the lead part, broken and arpeggiated ones the second part; each part still reaches the whole library. */
const CATEGORY_ORDER: Record<'part1' | 'part2', readonly string[]> = { part1: ['扫弦', '分解', '琶音'], part2: ['分解', '琶音', '扫弦'] };
/** Patterns of the library in the chosen metre, the part's preferred kind first, nearest tempo first. */
export function fretPool(track: 'part1' | 'part2', meter: Meter, bpm: number): Preset[] {
  const order = CATEGORY_ORDER[track];
  return FRET_PRESETS.map((p, i) => ({ p, i })).filter(x => x.p.ts[0] === meter[0] && x.p.ts[1] === meter[1] && x.p.spb === stepsPerBar(meter))
    .sort((a, b) => order.indexOf(a.p.c) - order.indexOf(b.p.c) || Math.abs(a.p.bpm - bpm) - Math.abs(b.p.bpm - bpm) || a.i - b.i).map(x => x.p);
}
/** A technique track: the verse takes the chosen pattern, the chorus a busier one of the same kind, the bridge a sparser one; intro, fill and outro are cut from the verse pattern. */
export function generateFret(draft: Draft, track: 'part1' | 'part2', sections: readonly SectionId[], variant: number): Generated {
  const pool = fretPool(track, draft.meter, draft.bpm);
  if (!pool.length) return { draft, source: '', material: false };
  const base = pool[Math.max(0, Math.floor(variant)) % pool.length]!, spb = stepsPerBar(draft.meter);
  const near = pool.filter(p => p !== base && p.c === base.c).slice(0, 8);
  const chorus = near.filter(p => presetDensity(p) > presetDensity(base)).sort((a, b) => presetDensity(b) - presetDensity(a))[0] ?? base;
  const bridge = near.filter(p => p !== chorus && presetDensity(p) <= presetDensity(base)).sort((a, b) => presetDensity(a) - presetDensity(b))[0] ?? near.find(p => p !== chorus) ?? base;
  const whole = (p: Preset, total: number) => tileCell(fretCell(presetSteps(p), p.m), p.b * p.spb, total);
  let next = draft;
  for (const id of sections) {
    const total = draftSteps(draft, id), steps = presetSteps(base);
    let cell: Cell;
    if (id === 'chorus') cell = whole(chorus, total);
    else if (id === 'bridge') cell = whole(bridge, total);
    else if (id === 'fill') { const from = (base.b - 1) * spb; cell = tileCell(fretCell(steps.slice(from, from + spb), base.m.slice(from, from + spb)), spb, total); }
    else if (id === 'outro') {
      // One bar of the pattern, then a single closing stroke on the last downbeat.
      const bar = steps.slice(0, spb), close = bar.find(Boolean) ?? null;
      cell = fretCell([...bar, close, ...Array.from({ length: Math.max(0, total - spb - 1) }, () => null)].slice(0, total), base.m.slice(0, spb));
    } else cell = whole(base, total);
    next = replaceCell(next, track, id, cell);
  }
  return { draft: next, source: base.n, material: true };
}
export function generateTrack(draft: Draft, track: TrackId, sections: readonly SectionId[], variant: number): Generated {
  return track === 'rhythm' ? generateRhythm(draft, sections, variant) : generateFret(draft, track, sections, variant);
}
export { FRET_ROWS };
