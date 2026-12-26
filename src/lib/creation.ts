/**
 * Creation window model: what a draft holds and how its grid is laid out.
 * Presentation and editing only: nothing here plays, generates or talks to the guitar.
 */
import { validTimbre } from './presetPolicy';

export type CreationKind = 'drum' | 'style';
export type TrackId = 'part1' | 'part2' | 'rhythm';
export type SectionId = 'introA' | 'introB' | 'verse' | 'chorus' | 'bridge' | 'fill' | 'outro';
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
  { id: 'd49', note: 49, name: '吊镲', short: '吊镲', group: 'cymbal' },
  { id: 'd51', note: 51, name: '叮叮镲', short: '叮叮', group: 'cymbal' },
  { id: 'd46', note: 46, name: '开镲', short: '开镲', group: 'hat' },
  { id: 'd42', note: 42, name: '闭镲', short: '闭镲', group: 'hat' },
  { id: 'd44', note: 44, name: '踩镲', short: '踩镲', group: 'hat' },
  { id: 'd48', note: 48, name: '高音嗵鼓', short: '高嗵', group: 'tom' },
  { id: 'd45', note: 45, name: '中音嗵鼓', short: '中嗵', group: 'tom' },
  { id: 'd41', note: 41, name: '落地嗵鼓', short: '低嗵', group: 'tom' },
  { id: 'd40', note: 40, name: '军鼓边击', short: '边击', group: 'snare' },
  { id: 'd38', note: 38, name: '军鼓', short: '军鼓', group: 'snare' },
  { id: 'd37', note: 37, name: '鼓边', short: '鼓边', group: 'snare' },
  { id: 'd36', note: 36, name: '底鼓', short: '底鼓', group: 'kick' },
];
/** FRET technique keys of the rhythm format; 10 and 14 are unused, 16/20 undefined, 18 is added by the writer, never edited. */
export const FRET_LANES: readonly Lane[] = [
  { id: 'f0', note: 0, name: '下扫', short: '下扫', group: 'strum' },
  { id: 'f1', note: 1, name: '制音下扫', short: '下制', group: 'strum' },
  { id: 'f2', note: 2, name: '上扫', short: '上扫', group: 'strum' },
  { id: 'f3', note: 3, name: '制音上扫', short: '上制', group: 'strum' },
  { id: 'f12', note: 12, name: '拨 1 弦', short: '1 弦', group: 'pluck' },
  { id: 'f11', note: 11, name: '拨 2 弦', short: '2 弦', group: 'pluck' },
  { id: 'f9', note: 9, name: '拨 3 弦', short: '3 弦', group: 'pluck' },
  { id: 'f7', note: 7, name: '拨 4 弦', short: '4 弦', group: 'pluck' },
  { id: 'f5', note: 5, name: '拨 5 弦', short: '5 弦', group: 'pluck' },
  { id: 'f4', note: 4, name: '拨 6 弦', short: '6 弦', group: 'pluck' },
  { id: 'f6', note: 6, name: '手掌静音', short: '掌静', group: 'mute' },
  { id: 'f8', note: 8, name: '拍弦', short: '拍弦', group: 'hit' },
  { id: 'f13', note: 13, name: '打板 1（开放）', short: '打板1', group: 'hit' },
  { id: 'f15', note: 15, name: '打板 2（闷音）', short: '打板2', group: 'hit' },
];
/** The bass of a drum machine is one sustain lane that follows the current chord. */
export const BASS_LANE: Lane = { id: 'bass', note: -1, name: '贝斯 · Sustain', short: '贝斯', group: 'bass' };
/** Sustain velocity layer of the bass voice. */
export const BASS_SUSTAIN = { min: 49, max: 110 } as const;
/** Bass velocity is kept beside the note length, in a row of its own that is never drawn as a lane. */
export const BASS_VEL_LANE = 'bassVel';
/** Scale a 1..127 velocity proportionally into the sustain layer, so a drum-machine bass never leaves it. */
export const sustainVelocity = (v: number) => BASS_SUSTAIN.min + Math.round((Math.max(1, Math.min(127, v)) - 1) * (BASS_SUSTAIN.max - BASS_SUSTAIN.min) / 126);
export const DEFAULT_VELOCITY = 96;
/** Default velocity of a new technique step, as in the reference pattern editor. */
export const FRET_VELOCITY = 80;

export const lanesFor = (track: TrackId) => track === 'rhythm' ? [...DRUM_LANES, BASS_LANE] : [...FRET_LANES];

export type ToneOption = { code: string; name: string };
/** Timbres the hardware accepts for the voices that take a bare timbre (no effects chain). */
export const PART2_TONES: readonly ToneOption[] = [{ code: 'GA010', name: '木吉他' }, { code: 'KA000', name: '原声钢琴' }];
/** Part 2 strumming may stay empty; the guitar is then sent the empty placeholder. */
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
  partType: Record<'part1' | 'part2', PartType>;
  tones: { part1: string | null; part2Pick: string; part2Strum: string; bass: string; drum: string };
  bassResend: boolean;
  cells: Record<string, Cell>;
};
export const cellKey = (track: TrackId, section: SectionId) => `${track}:${section}`;
export const loopBarsOf = (draft: Draft, section: SectionId): LoopBars => section === 'verse' || section === 'chorus' || section === 'bridge' ? draft.loopBars[section] : 4;
export const draftSteps = (draft: Draft, section: SectionId) => sectionSteps(section, draft.meter, loopBarsOf(draft, section));

export function createDraft(): Draft {
  return {
    name: '', style: 0, meter: [4, 4], bpm: 100,
    loopBars: { verse: 4, chorus: 4, bridge: 4 },
    partType: { part1: 'fret', part2: 'fret' },
    tones: { part1: null, part2Pick: 'GA010', part2Strum: EMPTY_TONE, bass: 'BE010', drum: 'DA000' },
    bassResend: false,
    cells: {},
  };
}
/** Hits in a cell (bass notes count once each). */
export function hitCount(cell: Cell | undefined): number {
  return cell ? Object.entries(cell).reduce((sum, [lane, steps]) => lane === BASS_VEL_LANE ? sum : sum + steps.filter(v => v > 0).length, 0) : 0;
}
/** Hits per step across every lane of a cell, for the overview preview. */
export function density(cell: Cell | undefined, steps: number): number[] {
  const out = Array.from({ length: steps }, () => 0);
  if (cell) for (const [id, lane] of Object.entries(cell)) if (id !== BASS_VEL_LANE) lane.forEach((v, i) => { if (v > 0 && i < steps) out[i] = (out[i] ?? 0) + 1; });
  return out;
}
/** Toggle one step: a rest becomes a hit at `value`, a hit becomes a rest. A bass note (value = length) gets a sustain velocity with it. Never mutates the draft. */
export function toggleStep(draft: Draft, track: TrackId, section: SectionId, lane: string, step: number, value: number, velocity = DEFAULT_VELOCITY): Draft {
  const key = cellKey(track, section), total = draftSteps(draft, section);
  if (step < 0 || step >= total) return draft;
  const cell = draft.cells[key] ?? {};
  const rowOf = (id: string) => Array.from({ length: total }, (_, i) => cell[id]?.[i] ?? 0);
  const row = rowOf(lane), on = !row[step];
  row[step] = on ? Math.max(1, Math.round(value)) : 0;
  if (lane !== BASS_LANE.id) return { ...draft, cells: { ...draft.cells, [key]: { ...cell, [lane]: row } } };
  const vel = rowOf(BASS_VEL_LANE);
  vel[step] = on ? bassVelocity(velocity) : 0;
  return { ...draft, cells: { ...draft.cells, [key]: { ...cell, [lane]: row, [BASS_VEL_LANE]: vel } } };
}
/** A bass velocity always lies inside the sustain layer. */
export const bassVelocity = (v: number) => Math.max(BASS_SUSTAIN.min, Math.min(BASS_SUSTAIN.max, Math.round(v)));
/** Replace a whole section of a track, trimmed or padded to the section's length. */
export function replaceCell(draft: Draft, track: TrackId, section: SectionId, cell: Cell): Draft {
  const total = draftSteps(draft, section);
  const next = Object.fromEntries(Object.entries(cell).map(([lane, steps]) => [lane, Array.from({ length: total }, (_, i) => steps[i] ?? 0)]));
  return { ...draft, cells: { ...draft.cells, [cellKey(track, section)]: next } };
}
export function setStep(draft: Draft, track: TrackId, section: SectionId, lane: string, step: number, value: number): Draft {
  const key = cellKey(track, section), total = draftSteps(draft, section);
  if (step < 0 || step >= total) return draft;
  const cell = draft.cells[key] ?? {};
  const row = Array.from({ length: total }, (_, i) => cell[lane]?.[i] ?? 0);
  row[step] = Math.max(0, Math.round(value));
  return { ...draft, cells: { ...draft.cells, [key]: { ...cell, [lane]: row } } };
}
/** Clear a whole section, or only the steps of one bar of it. */
export function clearSteps(draft: Draft, track: TrackId, section: SectionId, from = 0, count = Infinity): Draft {
  const key = cellKey(track, section), cell = draft.cells[key];
  if (!cell) return draft;
  const next: Cell = {};
  for (const [lane, steps] of Object.entries(cell)) next[lane] = steps.map((v, i) => i >= from && i < from + count ? 0 : v);
  return { ...draft, cells: { ...draft.cells, [key]: next } };
}
/** Copy `count` steps starting at `from` out of a cell. */
export function copySteps(draft: Draft, track: TrackId, section: SectionId, from: number, count: number): Cell {
  const cell = draft.cells[cellKey(track, section)] ?? {};
  return Object.fromEntries(Object.entries(cell).map(([lane, steps]) => [lane, Array.from({ length: count }, (_, i) => steps[from + i] ?? 0)]));
}
export function pasteSteps(draft: Draft, track: TrackId, section: SectionId, from: number, clip: Cell): Draft {
  const key = cellKey(track, section), total = draftSteps(draft, section);
  const cell = draft.cells[key] ?? {};
  const next: Cell = { ...cell };
  for (const [lane, steps] of Object.entries(clip)) {
    const row = Array.from({ length: total }, (_, i) => cell[lane]?.[i] ?? 0);
    steps.forEach((v, i) => { if (from + i < total) row[from + i] = v; });
    next[lane] = row;
  }
  return { ...draft, cells: { ...draft.cells, [key]: next } };
}
/** Changing metre or loop length keeps what still fits and drops the rest, so no hit lies outside its section. */
export function fitDraft(draft: Draft): Draft {
  const cells: Record<string, Cell> = {};
  for (const [key, cell] of Object.entries(draft.cells)) {
    const section = key.split(':')[1] as SectionId, total = draftSteps(draft, section);
    cells[key] = Object.fromEntries(Object.entries(cell).map(([lane, steps]) => [lane, Array.from({ length: total }, (_, i) => {
      const v = steps[i] ?? 0;
      return lane === BASS_LANE.id ? Math.min(v, total - i) : v;
    })]));
  }
  return { ...draft, cells };
}
