/**
 * Creation window model: what a draft holds and how its grid is laid out.
 * Presentation and editing only: nothing here plays, generates or talks to the guitar.
 */
import { validTimbre } from './presetPolicy';
import { TIMBRES } from '@/config/timbres';

export type CreationKind = 'drum' | 'style';
export type TrackId = 'part1' | 'part2' | 'rhythm';
/** Drum-machine sections, and the two patterns a guitar part holds instead (it has no song sections). */
export type PartPattern = 'pick' | 'strum';
export type SectionId = 'introA' | 'introB' | 'verse' | 'chorus' | 'bridge' | 'fill' | 'outro' | PartPattern;
export type PartBars = 2 | 4;
export type Meter = readonly [number, number];
export type PartType = 'fret' | 'key';
export type LoopBars = 4 | 8;

export const SECTIONS: readonly { id: SectionId; name: string; loop: boolean }[] = [
  { id: 'introA', name: '前奏 A', loop: false },
  { id: 'introB', name: '前奏 B', loop: false },
  { id: 'verse', name: '主歌', loop: true },
  { id: 'chorus', name: '副歌', loop: true },
  { id: 'bridge', name: '桥段', loop: true },
  { id: 'fill', name: '加花', loop: false },
  { id: 'outro', name: '尾奏', loop: false },
];
export const PART_SECTIONS: readonly { id: PartPattern; name: string; loop: boolean }[] = [
  { id: 'pick', name: '拨弦节奏型', loop: true },
  { id: 'strum', name: '扫弦节奏型', loop: true },
];
export const isPartPattern = (section: SectionId): section is PartPattern => section === 'pick' || section === 'strum';
export const sectionsFor = (track: TrackId): readonly { id: SectionId; name: string; loop: boolean }[] => track === 'rhythm' ? SECTIONS : PART_SECTIONS;
export const sectionName = (section: SectionId) => [...SECTIONS, ...PART_SECTIONS].find(s => s.id === section)?.name ?? '';
export const METERS: readonly Meter[] = [[4, 4], [3, 4], [2, 4], [6, 8]];
export const TRACK_NAMES: Record<TrackId, string> = { part1: '声部 1', part2: '声部 2', rhythm: '鼓机' };

/** Guitar play mode decides the document: free/intermediate edit a drum machine, beginner a style pack. */
export const kindForMode = (musicMode: number | null): CreationKind => musicMode === 2 ? 'style' : 'drum';
export const tracksFor = (kind: CreationKind): TrackId[] => kind === 'style' ? ['part1', 'part2', 'rhythm'] : ['rhythm'];
/** The standalone drum machine alone has the optional bass-tone resend; a style pack always sends its bass tone. */
export const hasBassResend = (kind: CreationKind) => kind === 'drum';

/** Sixteenth-note steps in one bar. */
export const stepsPerBar = (meter: Meter) => meter[0] * 16 / meter[1];
/** Steps that make one beat: a quarter in x/4, a dotted quarter in 6/8. */
export const stepsPerBeat = (meter: Meter) => meter[1] === 8 ? 6 : 4;
/** Section length in bars: intro A one bar, intro B half a bar in 4/4 and 6/8, loops 4 or 8, fill one, outro two. */
export function sectionBars(section: SectionId, meter: Meter, loopBars: LoopBars = 4): number {
  if (section === 'introA' || section === 'fill') return 1;
  if (section === 'introB') return (meter[0] === 4 && meter[1] === 4) || (meter[0] === 6 && meter[1] === 8) ? 0.5 : 1;
  if (section === 'outro') return 2;
  return loopBars;
}
export const sectionSteps = (section: SectionId, meter: Meter, loopBars: LoopBars = 4) => Math.round(sectionBars(section, meter, loopBars) * stepsPerBar(meter));

export type Lane = { id: string; note: number; name: string; short: string; group: string };
/** GM drum rows, top to bottom; snare 38 and rim 40 stay separate samples. */
export const DRUM_LANES: readonly Lane[] = [
  { id: 'd49', note: 49, name: '吊镲 1', short: '吊镲1', group: 'cymbal' },
  { id: 'd57', note: 57, name: '吊镲 2', short: '吊镲2', group: 'cymbal' },
  { id: 'd51', note: 51, name: '叮叮镲', short: '叮叮', group: 'cymbal' },
  { id: 'd53', note: 53, name: '镲帽', short: '镲帽', group: 'cymbal' },
  { id: 'd46', note: 46, name: '开镲', short: '开镲', group: 'hat' },
  { id: 'd42', note: 42, name: '闭镲', short: '闭镲', group: 'hat' },
  { id: 'd44', note: 44, name: '踩镲', short: '踩镲', group: 'hat' },
  { id: 'd48', note: 48, name: '高音嗵鼓', short: '高嗵', group: 'tom' },
  { id: 'd47', note: 47, name: '中高音嗵鼓', short: '中高嗵', group: 'tom' },
  { id: 'd45', note: 45, name: '中音嗵鼓', short: '中嗵', group: 'tom' },
  { id: 'd43', note: 43, name: '低音嗵鼓', short: '低嗵', group: 'tom' },
  { id: 'd41', note: 41, name: '落地嗵鼓', short: '落地嗵', group: 'tom' },
  { id: 'd39', note: 39, name: '拍手', short: '拍手', group: 'snare' },
  { id: 'd40', note: 40, name: '军鼓边击', short: '边击', group: 'snare' },
  { id: 'd38', note: 38, name: '军鼓', short: '军鼓', group: 'snare' },
  { id: 'd37', note: 37, name: '鼓边', short: '鼓边', group: 'snare' },
  { id: 'd36', note: 36, name: '底鼓', short: '底鼓', group: 'kick' },
];
/** GM notes without a row of their own play on the nearest row of the same instrument family; anything else is left out. */
const DRUM_ALIAS: Readonly<Record<number, number>> = { 35: 36, 50: 48, 52: 57, 55: 57, 59: 51, 58: 51, 54: 42, 56: 53 };
export const drumLaneFor = (note: number): string | null => { const n = DRUM_ALIAS[note] ?? note; return DRUM_LANES.some(l => l.note === n) ? `d${n}` : null; };
/** FRET techniques of the rhythm format, in menu order. Note 10 is the mute bar, 18 pick noise (added on output), 16/20 undefined. */
export const FRET_LANES: readonly Lane[] = [
  { id: 'f0', note: 0, name: '下扫', short: '下扫', group: 'strum' },
  { id: 'f1', note: 1, name: '制音下扫', short: '下制', group: 'strum' },
  { id: 'f2', note: 2, name: '上扫', short: '上扫', group: 'strum' },
  { id: 'f3', note: 3, name: '制音上扫', short: '上制', group: 'strum' },
  { id: 'f12', note: 12, name: '拨 1 弦', short: '拨1弦', group: 'pluck' },
  { id: 'f11', note: 11, name: '拨 2 弦', short: '拨2弦', group: 'pluck' },
  { id: 'f9', note: 9, name: '拨 3 弦', short: '拨3弦', group: 'pluck' },
  { id: 'f7', note: 7, name: '拨 4 弦', short: '拨4弦', group: 'pluck' },
  { id: 'f5', note: 5, name: '拨 5 弦', short: '拨5弦', group: 'pluck' },
  { id: 'f4', note: 4, name: '拨 6 弦', short: '拨6弦', group: 'pluck' },
  { id: 'f6', note: 6, name: '手掌静音', short: '掌静', group: 'mute' },
  { id: 'f8', note: 8, name: '拍弦', short: '拍弦', group: 'hit' },
  { id: 'f13', note: 13, name: '打板 1（开放）', short: '打板1', group: 'hit' },
  { id: 'f15', note: 15, name: '打板 2（闷音）', short: '打板2', group: 'hit' },
];
/** Arpeggio: a virtual technique that rolls chosen strings, each with its own velocity. */
export const ARP_CODE = 100;
/** Notes the six strings pick, index 0 = string 6 … index 5 = string 1. */
export const STRING_NOTES = [4, 5, 7, 9, 11, 12] as const;
/** Technique velocity range of the firmware-verified pattern editor. */
export const FRET_VEL = { min: 22, max: 108 } as const;
export const clampFretVel = (v: number) => Math.max(FRET_VEL.min, Math.min(FRET_VEL.max, Math.round(v)));
/** A technique track holds one technique per step: rows for the technique (note + 1), its velocity, the mute bar and the arpeggio's direction and strings. */
export const FRET_ROWS = { note: 'fn', vel: 'fv', mute: 'fm', up: 'fu', arp: ['fa0', 'fa1', 'fa2', 'fa3', 'fa4', 'fa5'] } as const;
export type FretStep = { note: number; vel: number; arp?: number[]; up?: boolean };
export function fretStepAt(cell: Cell | undefined, step: number): FretStep | null {
  const code = cell?.[FRET_ROWS.note]?.[step] ?? 0;
  if (!code) return null;
  const note = code - 1, vel = clampFretVel(cell?.[FRET_ROWS.vel]?.[step] || FRET_VELOCITY);
  if (note !== ARP_CODE) return { note, vel };
  return { note, vel, arp: FRET_ROWS.arp.map(id => { const v = cell?.[id]?.[step] ?? 0; return v ? clampFretVel(v) : 0; }), up: !!cell?.[FRET_ROWS.up]?.[step] };
}
export const fretMuteAt = (cell: Cell | undefined, step: number) => !!cell?.[FRET_ROWS.mute]?.[step];
/** Strings an arpeggio rolls when nothing else is known: every string of the chord being auditioned. */
export const arpStep = (vel: number, strings: readonly boolean[] = [true, true, true, true, true, true], up = false): FretStep => {
  const v = clampFretVel(vel);
  return { note: ARP_CODE, vel: v, arp: STRING_NOTES.map((_, k) => strings[k] ? v : 0), up };
};
/** An arpeggio keeps at least one string and its velocity is that of its loudest string. */
export function normalizeFretStep(step: FretStep): FretStep {
  if (step.note !== ARP_CODE) return { note: step.note, vel: clampFretVel(step.vel) };
  const arp = STRING_NOTES.map((_, k) => { const v = step.arp?.[k] ?? 0; return v ? clampFretVel(v) : 0; });
  if (!arp.some(Boolean)) arp[0] = clampFretVel(step.vel);
  return { note: ARP_CODE, vel: Math.max(...arp), arp, up: !!step.up };
}
/** Scale a step's velocity: a plain technique moves by `delta`, an arpeggio scales every string by the same percentage. */
export function nudgeFretStep(step: FretStep, delta: number): FretStep {
  if (step.note !== ARP_CODE) return { note: step.note, vel: clampFretVel(step.vel + delta) };
  const peak = Math.max(1, ...(step.arp ?? [])), ratio = clampFretVel(peak + delta) / peak;
  return normalizeFretStep({ ...step, arp: (step.arp ?? []).map(v => v ? clampFretVel(v * ratio) : 0) });
}
/** The bass of a drum machine is one sustain lane that follows the current chord. */
export const BASS_LANE: Lane = { id: 'bass', note: -1, name: '贝斯 · Sustain', short: '贝斯', group: 'bass' };
/** Sustain velocity layer of the bass voice. */
export const BASS_SUSTAIN = { min: 49, max: 110 } as const;
/** Bass velocity is kept beside the note length, in a row of its own that is never drawn as a lane. */
export const BASS_VEL_LANE = 'bassVel';
/** Bass pitch on the root of C (48 = the root itself); 0 also means the root. */
export const BASS_PITCH_LANE = 'bassPitch';
export const BASS_ROOT = 48;
/** Rows that describe a note of another row: never counted or drawn as hits. */
const AUX_ROWS: ReadonlySet<string> = new Set([BASS_VEL_LANE, BASS_PITCH_LANE, 'fv', 'fm', 'fu', 'fa0', 'fa1', 'fa2', 'fa3', 'fa4', 'fa5']);
/** Scale a 1..127 velocity proportionally into the sustain layer, so a drum-machine bass never leaves it. */
export const sustainVelocity = (v: number) => BASS_SUSTAIN.min + Math.round((Math.max(1, Math.min(127, v)) - 1) * (BASS_SUSTAIN.max - BASS_SUSTAIN.min) / 126);
export const DEFAULT_VELOCITY = 96;
/** Default velocity of a new technique step, as in the reference pattern editor. */
export const FRET_VELOCITY = 80;
export const isFretTrack = (track: TrackId) => track !== 'rhythm';

export const lanesFor = (_track: TrackId) => [...DRUM_LANES, BASS_LANE];

export type ToneOption = { code: string; name: string };
/** Part 2 takes a bare timbre (no effects chain): every sound quality except the two basses; GA010 stays for saved discs. */
export const PART2_TONES: readonly ToneOption[] = [{ code: 'GA010', name: '木吉他' }, ...TIMBRES.filter(t => t.code !== 'BE000' && t.code !== 'BA000')];
/** Either part pattern may stay empty; the guitar receives the empty placeholder. */
export const EMPTY_TONE = 'NN000';
export const BASS_TONES: readonly ToneOption[] = [{ code: 'BE010', name: '电声贝斯' }, { code: 'BA010', name: '原声贝斯' }];
export const DRUM_TONES: readonly ToneOption[] = [{ code: 'DA000', name: '流行套鼓' }, { code: 'DA001', name: '摇滚套鼓' }, { code: 'DE000', name: '808 套鼓' }];
/** Part 1 plays a saved tone (timbre + effects): only presets with a valid timbre are offered, nothing else. */
export function part1Tones(presets: readonly { name?: unknown; timbre?: unknown }[]): string[] {
  return presets.filter(p => typeof p.name === 'string' && p.name.trim() && validTimbre(p.timbre)).map(p => p.name as string);
}

/** Hardware slots a drum machine or style pack can be written to. */
export const HARDWARE_SLOTS = 30;
export const BPM_MIN = 40, BPM_MAX = 300;

/** velocity per step, 0 = rest; the bass lane holds the note length in steps at its first step instead. */
export type Cell = Record<string, number[]>;
export type Draft = {
  name: string;
  style: number;
  meter: Meter;
  bpm: number;
  loopBars: Record<'verse' | 'chorus' | 'bridge', LoopBars>;
  /** Each part pattern chooses 2 or 4 bars of its own. */
  partBars: Record<'part1' | 'part2', Record<PartPattern, PartBars>>;
  partType: Record<'part1' | 'part2', PartType>;
  tones: { part1: string | null; part2Pick: string; part2Strum: string; bass: string; drum: string };
  bassResend: boolean;
  cells: Record<string, Cell>;
  /** Preserve exact bundled drum/bass microtiming until that section is edited. */
  sourceRhythm?: Record<string, { signature: string; steps: number; events: import('./creationRhythm').RhythmEvent[] }>;
};
export const cellKey = (track: TrackId, section: SectionId) => `${track}:${section}`;
/** Empty tones retain cells but disable the corresponding pattern. */
export function patternHasTone(draft: Draft, track: TrackId, section: SectionId): boolean {
  if (track === 'rhythm') return true;
  if (track === 'part1') return !!draft.tones.part1;
  return (section === 'pick' ? draft.tones.part2Pick : draft.tones.part2Strum) !== EMPTY_TONE;
}
export const loopBarsOf = (draft: Draft, section: SectionId): LoopBars => section === 'verse' || section === 'chorus' || section === 'bridge' ? draft.loopBars[section] : 4;
export const partBarsOf = (draft: Draft, track: TrackId, section: PartPattern): PartBars => draft.partBars[track === 'part2' ? 'part2' : 'part1'][section];
export const draftSteps = (draft: Draft, track: TrackId, section: SectionId) => isPartPattern(section)
  ? partBarsOf(draft, track, section) * stepsPerBar(draft.meter) : sectionSteps(section, draft.meter, loopBarsOf(draft, section));

export function createDraft(): Draft {
  return {
    name: '', style: 0, meter: [4, 4], bpm: 100,
    loopBars: { verse: 4, chorus: 4, bridge: 4 },
    partBars: { part1: { pick: 2, strum: 2 }, part2: { pick: 2, strum: 2 } },
    partType: { part1: 'fret', part2: 'fret' },
    tones: { part1: null, part2Pick: 'GA010', part2Strum: EMPTY_TONE, bass: 'BE010', drum: 'DA000' },
    bassResend: false,
    cells: {},
  };
}
/** Hits in a cell (bass notes count once each). */
export function hitCount(cell: Cell | undefined): number {
  return cell ? Object.entries(cell).reduce((sum, [lane, steps]) => AUX_ROWS.has(lane) ? sum : sum + steps.filter(v => v > 0).length, 0) : 0;
}
/** Hits per step across every lane of a cell, for the overview preview. */
export function density(cell: Cell | undefined, steps: number): number[] {
  const out = Array.from({ length: steps }, () => 0);
  if (cell) for (const [id, lane] of Object.entries(cell)) if (!AUX_ROWS.has(id)) lane.forEach((v, i) => { if (v > 0 && i < steps) out[i] = (out[i] ?? 0) + 1; });
  return out;
}
/** Toggle one step: a rest becomes a hit at `value`, a hit becomes a rest. A bass note (value = length) gets a sustain velocity with it. Never mutates the draft. */
export function toggleStep(draft: Draft, track: TrackId, section: SectionId, lane: string, step: number, value: number, velocity = DEFAULT_VELOCITY): Draft {
  const key = cellKey(track, section), total = draftSteps(draft, track, section);
  if (step < 0 || step >= total) return draft;
  const cell = draft.cells[key] ?? {};
  const rowOf = (id: string) => Array.from({ length: total }, (_, i) => cell[id]?.[i] ?? 0);
  const row = rowOf(lane), on = !row[step];
  row[step] = on ? Math.max(1, Math.round(value)) : 0;
  if (lane !== BASS_LANE.id) return { ...draft, cells: { ...draft.cells, [key]: { ...cell, [lane]: row } } };
  const vel = rowOf(BASS_VEL_LANE), pitch = rowOf(BASS_PITCH_LANE);
  vel[step] = on ? bassVelocity(velocity) : 0;
  pitch[step] = on ? BASS_ROOT : 0;
  return { ...draft, cells: { ...draft.cells, [key]: { ...cell, [lane]: row, [BASS_VEL_LANE]: vel, [BASS_PITCH_LANE]: pitch } } };
}
/** A bass velocity always lies inside the sustain layer. */
export const bassVelocity = (v: number) => Math.max(BASS_SUSTAIN.min, Math.min(BASS_SUSTAIN.max, Math.round(v)));
/** Replace a whole section of a track, trimmed or padded to the section's length. */
export function replaceCell(draft: Draft, track: TrackId, section: SectionId, cell: Cell): Draft {
  const total = draftSteps(draft, track, section);
  const next = Object.fromEntries(Object.entries(cell).map(([lane, steps]) => [lane, Array.from({ length: total }, (_, i) => steps[i] ?? 0)]));
  return { ...draft, cells: { ...draft.cells, [cellKey(track, section)]: next } };
}
export function setStep(draft: Draft, track: TrackId, section: SectionId, lane: string, step: number, value: number): Draft {
  const key = cellKey(track, section), total = draftSteps(draft, track, section);
  if (step < 0 || step >= total) return draft;
  const cell = draft.cells[key] ?? {};
  const row = Array.from({ length: total }, (_, i) => cell[lane]?.[i] ?? 0);
  row[step] = Math.max(0, Math.round(value));
  return { ...draft, cells: { ...draft.cells, [key]: { ...cell, [lane]: row } } };
}
/** Write or clear the technique of one step; the mute bar under it is untouched. */
export function setFretStep(draft: Draft, track: TrackId, section: SectionId, step: number, value: FretStep | null): Draft {
  const key = cellKey(track, section), total = draftSteps(draft, track, section);
  if (step < 0 || step >= total) return draft;
  const cell = draft.cells[key] ?? {}, next: Cell = { ...cell };
  const put = (id: string, v: number) => { const row = Array.from({ length: total }, (_, i) => cell[id]?.[i] ?? 0); row[step] = v; next[id] = row; };
  const s = value ? normalizeFretStep(value) : null;
  put(FRET_ROWS.note, s ? s.note + 1 : 0);
  put(FRET_ROWS.vel, s ? s.vel : 0);
  put(FRET_ROWS.up, s?.up ? 1 : 0);
  FRET_ROWS.arp.forEach((id, k) => put(id, s?.arp?.[k] ?? 0));
  return { ...draft, cells: { ...draft.cells, [key]: next } };
}
/** Flip the mute bar (note 10) under one step. */
export function toggleFretMute(draft: Draft, track: TrackId, section: SectionId, step: number): Draft {
  return setStep(draft, track, section, FRET_ROWS.mute, step, fretMuteAt(draft.cells[cellKey(track, section)], step) ? 0 : 1);
}
/** Clear a whole section, or only the steps of one bar of it. */
export function clearSteps(draft: Draft, track: TrackId, section: SectionId, from = 0, count = Infinity): Draft {
  const key = cellKey(track, section), cell = draft.cells[key];
  if (!cell) return draft;
  const next: Cell = {};
  for (const [lane, steps] of Object.entries(cell)) next[lane] = steps.map((v, i) => i >= from && i < from + count ? 0 : v);
  return { ...draft, cells: { ...draft.cells, [key]: next } };
}
/** Fine-tune a span: every velocity moves by a small random amount; no note is added, removed or leaves its allowed range. */
export function varyVelocities(draft: Draft, track: TrackId, section: SectionId, from = 0, count = Infinity, random: () => number = Math.random, spread = 6): Draft {
  const key = cellKey(track, section), cell = draft.cells[key];
  if (!cell) return draft;
  const clampOf = (id: string) => id === BASS_VEL_LANE ? bassVelocity : id === FRET_ROWS.vel || (FRET_ROWS.arp as readonly string[]).includes(id) ? clampFretVel : /^d\d+$/.test(id) ? (v: number) => Math.max(1, Math.min(127, Math.round(v))) : null;
  const next: Cell = {};
  for (const [id, steps] of Object.entries(cell)) { const clamp = clampOf(id); next[id] = clamp ? steps.map((v, i) => v > 0 && i >= from && i < from + count ? clamp(v + (random() * 2 - 1) * spread) : v) : steps; }
  // An arpeggio's own velocity stays that of its loudest string.
  const vel = next[FRET_ROWS.vel];
  if (vel) next[FRET_ROWS.vel] = vel.map((v, i) => next[FRET_ROWS.note]?.[i] === ARP_CODE + 1 ? Math.max(...FRET_ROWS.arp.map(id => next[id]?.[i] ?? 0), v) : v);
  return { ...draft, cells: { ...draft.cells, [key]: next } };
}
/** Copy `count` steps starting at `from` out of a cell. */
export function copySteps(draft: Draft, track: TrackId, section: SectionId, from: number, count: number): Cell {
  const cell = draft.cells[cellKey(track, section)] ?? {};
  return Object.fromEntries(Object.entries(cell).map(([lane, steps]) => [lane, Array.from({ length: count }, (_, i) => steps[from + i] ?? 0)]));
}
export function pasteSteps(draft: Draft, track: TrackId, section: SectionId, from: number, clip: Cell): Draft {
  const key = cellKey(track, section), total = draftSteps(draft, track, section);
  const cell = draft.cells[key] ?? {};
  const next: Cell = { ...cell };
  for (const [lane, steps] of Object.entries(clip)) {
    const row = Array.from({ length: total }, (_, i) => cell[lane]?.[i] ?? 0);
    steps.forEach((v, i) => { if (from + i < total) row[from + i] = v; });
    next[lane] = row;
  }
  return { ...draft, cells: { ...draft.cells, [key]: next } };
}
/** Choose 2 or 4 bars for one part pattern; going back to 2 cuts what lies beyond. */
export function setPartBars(draft: Draft, track: 'part1' | 'part2', section: PartPattern, bars: PartBars): Draft {
  const next: Draft = { ...draft, partBars: { ...draft.partBars, [track]: { ...draft.partBars[track], [section]: bars } } };
  const key = cellKey(track, section), cell = draft.cells[key];
  if (!cell) return next;
  const total = draftSteps(next, track, section);
  return { ...next, cells: { ...next.cells, [key]: Object.fromEntries(Object.entries(cell).map(([lane, steps]) => [lane, steps.slice(0, total)])) } };
}
/** Changing metre or loop length keeps what still fits and drops the rest, so no hit lies outside its section. */
export function fitDraft(draft: Draft): Draft {
  const cells: Record<string, Cell> = {};
  for (const [key, cell] of Object.entries(draft.cells)) {
    const [track, section] = key.split(':') as [TrackId, SectionId], total = draftSteps(draft, track, section);
    cells[key] = Object.fromEntries(Object.entries(cell).map(([lane, steps]) => [lane, Array.from({ length: total }, (_, i) => {
      const v = steps[i] ?? 0;
      return lane === BASS_LANE.id ? Math.min(v, total - i) : v;
    })]));
  }
  return { ...draft, cells };
}
