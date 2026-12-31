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
  ARP_CODE, BASS_LANE, BASS_PITCH_LANE, BASS_VEL_LANE, FRET_ROWS, SECTIONS, bassVelocity, cellKey, draftSteps, drumLaneFor, fitDraft, isPartPattern, replaceCell, stepsPerBar, sustainVelocity,
  type Cell, type Draft, type FretStep, type Meter, type PartPattern, type SectionId, type TrackId,
} from './creation';
import { STEP_TICKS, fretCell, tileCell } from './creationRhythm';
import { RHY_ROW_LIMIT, drumRecords } from './creationHardware';
import { drumPlan, generateDrumTrack, type DrumSpec } from './muse/drums';
import { drumBassSeed, generateDrumBass } from './muse/drum-bass';
import { TEMPO_BANDS } from './muse/taxonomy';

type SourceSection = { beats: number; notes: number[][] };
type Disc = { name: string; bpm: number; ts: number[]; feel: string; sections: Record<string, SourceSection> };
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

export type Generated = { draft: Draft; source: string; material: boolean; bpm?: number; trimmed?: number; shortened?: boolean };

const isAccent = (lane: string, velocity: number) => lane === 'd36' || lane === 'd39' || ((lane === 'd37' || lane === 'd38' || lane === 'd40') && velocity >= 60);
/**
 * Holds the drum file to the hardware row limit by thinning what was just generated: one hit at a time from the busiest
 * cymbal, percussion or ghost-snare voice, off the beat first. Kick, clap and accented snare stay.
 */
export function fitDrumRows(draft: Draft, sections: readonly SectionId[], from = 0, count = Infinity): { draft: Draft; removed: number } {
  const excess = drumRecords(draft).length - RHY_ROW_LIMIT;
  if (excess <= 0) return { draft, removed: 0 };
  const cells = { ...draft.cells };
  const voices: { row: number[]; steps: number[] }[] = [];
  for (const section of sections) {
    const key = cellKey('rhythm', section), source = cells[key];
    if (!source) continue;
    const cell: Cell = { ...source };
    cells[key] = cell;
    for (const [lane, values] of Object.entries(source)) {
      if (!/^d\d+$/.test(lane)) continue;
      const row = cell[lane] = [...values];
      const steps = row.map((v, i) => v > 0 && i >= from && i < from + count && !(section === 'outro' && i >= stepsPerBar(draft.meter)) && !isAccent(lane, v) ? i : -1).filter(i => i >= 0);
      if (steps.length) voices.push({ row, steps });
    }
  }
  let removed = 0;
  while (removed < excess) {
    const voice = voices.reduce<typeof voices[number] | undefined>((best, v) => v.steps.length > (best?.steps.length ?? 0) ? v : best, undefined);
    if (!voice) break;
    const onBeat = (i: number) => (i % 4 === 0 ? 1 : 0);
    const spread = (i: number) => (i * 2654435761) % 4294967296;
    const victim = voice.steps.reduce((a, b) => (onBeat(b) - onBeat(a) || (voice.row[b] ?? 0) - (voice.row[a] ?? 0) || spread(b) - spread(a)) < 0 ? b : a);
    voice.row[victim] = 0;
    voice.steps.splice(voice.steps.indexOf(victim), 1);
    removed++;
  }
  return { draft: { ...draft, cells }, removed };
}

/** Whole generated sections: 8-bar loops go back to 4 bars first (the material repeats after 4), then weak hits are thinned. */
function holdRowLimit(draft: Draft, sections: readonly SectionId[]) {
  let next = draft, shortened = false;
  for (const id of sections) {
    if (drumRecords(next).length <= RHY_ROW_LIMIT) break;
    if ((id !== 'verse' && id !== 'chorus' && id !== 'bridge') || next.loopBars[id] !== 8) continue;
    next = fitDraft({ ...next, loopBars: { ...next.loopBars, [id]: 4 } });
    shortened = true;
  }
  const fit = fitDrumRows(next, sections);
  return { draft: fit.draft, trimmed: fit.removed, shortened };
}
/** Only generated drums are normalised; manual edits and bass notes remain untouched. */
export function finishGeneratedOutro(draft: Draft): Draft {
  const key = cellKey('rhythm', 'outro'), source = draft.cells[key] ?? {}, bar = stepsPerBar(draft.meter);
  const total = draftSteps(draft, 'rhythm', 'outro');
  const cell: Cell = { ...source };
  const choose = (lanes: readonly string[], fallback: string, velocity: number) => {
    const hits = lanes.flatMap(lane => (source[lane] ?? []).map((v, i) => ({ lane, v, i })).filter(h => h.v > 0));
    hits.sort((a, b) => Math.abs(a.i - bar) - Math.abs(b.i - bar) || b.v - a.v);
    return hits[0] ?? { lane: fallback, v: velocity, i: bar };
  };
  const kick = choose(['d36'], 'd36', 100);
  const cymLanes = ['d49', 'd52', 'd55', 'd57', 'd46'];
  const cym = choose(cymLanes.some(l => (source[l] ?? []).some(v => v > 0)) ? cymLanes : ['d42'], 'd49', 90);
  for (const [lane, row] of Object.entries(source)) if (/^d\d+$/.test(lane)) cell[lane] = row.map((v, i) => i < bar ? v : 0);
  for (const hit of [kick, cym]) { const row = cell[hit.lane] ??= zero(total); row[bar] = hit.v; }
  return { ...draft, cells: { ...draft.cells, [key]: cell } };
}
/** Sections a generate action fills: all of them, or the one that is open. */
export const ALL_SECTIONS: readonly SectionId[] = SECTIONS.map(s => s.id);

/** Drum machine (drums + bass). `variant` walks the material discs first and then the generator's seeds, so repeated presses give new takes. */
export function generateRhythm(draft: Draft, sections: readonly SectionId[], variant: number): Generated {
  const material = rhythmMaterial(draft.style, draft.meter), v = Math.max(0, Math.floor(variant));
  const src = material[v];
  let next = draft;
  if (src) {
    for (const id of sections) { const cell = materialCell(src, id, draftSteps(draft, 'rhythm', id)); if (cell) next = replaceCell(next, 'rhythm', id, cell); }
    if (sections.includes('outro')) next = finishGeneratedOutro(next);
    return { ...holdRowLimit(next, sections), source: src.disc.name, material: true, bpm: src.disc.bpm };
  }
  const cells = museCells(draft, v - material.length);
  for (const id of sections) { const g = cells[id]; if (g) next = replaceCell(next, 'rhythm', id, tileCell(g.cell, g.steps, draftSteps(draft, 'rhythm', id))); }
  if (sections.includes('outro')) next = finishGeneratedOutro(next);
  return { ...holdRowLimit(next, sections), source: '', material: false };
}

/* ------------------------------ technique tracks ------------------------------ */

type Preset = { n: string; en: string; c: string; ts: number[]; b: number; spb: number; bpm: number; s: (0 | [number, number] | [number, number, number[], number])[]; m: number[] };
export const FRET_PRESETS = presetData as unknown as Preset[];
const presetSteps = (p: Preset): (FretStep | null)[] => p.s.map(x => !x ? null : x[0] === ARP_CODE ? { note: ARP_CODE, vel: x[1], arp: (x[2] ?? []).slice(0, 6), up: !!x[3] } : { note: x[0], vel: x[1] });
/** A plucked pattern comes from the broken and arpeggiated kinds, a strummed one from the strums. */
const PATTERN_CATEGORIES: Record<PartPattern, readonly string[]> = { pick: ['分解', '琶音'], strum: ['扫弦'] };
/** Patterns of the library for one part pattern in the chosen metre, nearest tempo first. */
export function fretPool(pattern: PartPattern, meter: Meter, bpm: number): Preset[] {
  const kinds = PATTERN_CATEGORIES[pattern];
  return FRET_PRESETS.map((p, i) => ({ p, i })).filter(x => kinds.includes(x.p.c) && x.p.ts[0] === meter[0] && x.p.ts[1] === meter[1] && x.p.spb === stepsPerBar(meter))
    .sort((a, b) => kinds.indexOf(a.p.c) - kinds.indexOf(b.p.c) || Math.abs(a.p.bpm - bpm) - Math.abs(b.p.bpm - bpm) || a.i - b.i).map(x => x.p);
}
/** Each part pattern takes one library pattern, repeated or cut to its 2 or 4 bars; part 2 starts one further along so the parts differ. */
export function generateFret(draft: Draft, track: 'part1' | 'part2', sections: readonly SectionId[], variant: number): Generated {
  let next = draft;
  const names: string[] = [];
  for (const id of sections) {
    if (!isPartPattern(id)) continue;
    const pool = fretPool(id, draft.meter, draft.bpm);
    if (!pool.length) continue;
    const base = pool[(Math.max(0, Math.floor(variant)) + (track === 'part2' ? 1 : 0)) % pool.length]!;
    next = replaceCell(next, track, id, tileCell(fretCell(presetSteps(base), base.m), base.b * base.spb, draftSteps(draft, track, id)));
    names.push(base.n);
  }
  return { draft: next, source: names.join(' / '), material: names.length > 0 };
}
export function generateTrack(draft: Draft, track: TrackId, sections: readonly SectionId[], variant: number): Generated {
  return track === 'rhythm' ? generateRhythm(draft, sections, variant) : generateFret(draft, track, sections, variant);
}
export { FRET_ROWS };
