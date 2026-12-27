/** Captured 480-PPQ RHY records, not MIDI bytes. WRITE_SEG uses packet ordinal BE (the workbook's offset description disagrees with the real capture). */
import { cellKey, draftSteps, EMPTY_TONE, type Draft, type CreationKind, type SectionId, type TrackId } from './creation';
import { sectionEvents, STEP_TICKS, type RhythmEvent } from './creationRhythm';
import { type Command } from './protocol/xmos';

export type ResourceRecord = { type: number; param: number; usage: number; value: number; start: number; end: number };
export type HardwareTone = { timbre: string; fx: readonly Uint8Array[] };
export type HardwareDocument = { cfgId: number; kind: CreationKind; draft: Draft; nameZh: string; nameEn: string; tone: HardwareTone | null };
export type WriteProgress = { done: number; total: number };
const cmd = (op: number, id: number, bytes: number[]): Command => ({ op, cmd: id, payload: Uint8Array.from(bytes) });
export const le32 = (n: number) => [n & 255, n >>> 8 & 255, n >>> 16 & 255, n >>> 24 & 255];
export function recordBytes(r: ResourceRecord): number[] { return [r.type, r.param, r.usage, r.value, ...le32(r.start), ...le32(r.end)]; }
/** UTF-8 fixed field, cut on a character boundary, not in the middle of a Chinese name. */
export function resourceName(name: string): number[] {
  const out: number[] = [];
  for (const char of name.trim()) { const b = [...new TextEncoder().encode(char)]; if (out.length + b.length > 32) break; out.push(...b); }
  return [...out, ...Array(32 - out.length).fill(0)];
}
/** MIDItoTXT: markers, tempo, metre, controllers, notes at the same timestamp. */
export function recordPriority(r: ResourceRecord): number {
  if (r.type === 2 || r.type === 5) return 0;
  if (r.type === 1) return r.param === 0 ? 1 : 2;
  return r.type === 4 ? 3 : 4;
}
export function sortRecords(records: ResourceRecord[]): ResourceRecord[] {
  return records.sort((a, b) => a.start - b.start || recordPriority(a) - recordPriority(b));
}
/** MIDItoTXT's HALF_RHY grouping is not always half a bar. */
export function patternMarkerTicks(meter: readonly [number, number]): number {
  return meter[0] === 3 || meter[0] === 6 ? (meter[1] === 8 ? 720 : 1440) : 960;
}
function headers(draft: Draft, end: number): ResourceRecord[] {
  return [
    { type: 1, param: 0, usage: 255, value: 255, start: 0, end: Math.round(60_000_000 / draft.bpm) },
    { type: 1, param: 1, usage: draft.meter[0], value: 255, start: 0, end: draft.meter[1] },
    ...[0x13, 0x14].map(usage => ({ type: 4, param: 64, usage, value: 0, start: 0, end })),
  ];
}
const eventRecord = (e: RhythmEvent, offset: number, end: number, usage?: number): ResourceRecord => {
  // Written arpeggios roll at 14ms, converted to ticks by the caller (no audition randomness in saved files).
  const start = Math.min(end - 1, offset + Math.round(e.tick));
  return { type: 0, param: e.note, usage: usage ?? (e.voice === 'bass' ? 0x14 : 0x13), value: e.velocity, start, end: Math.min(end, start + Math.max(1, Math.round(e.duration))) };
};
/** Native sections; MARK_FILL is independent and never replaces MAIN hits. */
const ORDER: readonly [SectionId, number][] = [['introA', 0x0a], ['introB', 0x10], ['verse', 0x0b], ['bridge', 0x11], ['chorus', 0x0c], ['fill', 0x0d], ['outro', 0x0e]];
export function eventsOf(d: Draft, track: TrackId, section: SectionId): RhythmEvent[] {
  const key = cellKey(track, section), raw = d.sourceRhythm?.[key];
  return raw && raw.signature === JSON.stringify(d.cells[key] ?? {}) && raw.steps === draftSteps(d, track, section)
    ? raw.events : sectionEvents(track, d.cells[key], draftSteps(d, track, section));
}
export function drumRecords(d: Draft): ResourceRecord[] {
  const end = ORDER.reduce((n, [s]) => n + draftSteps(d, 'rhythm', s) * STEP_TICKS, 0);
  const out: ResourceRecord[] = [{ type: 2, param: 0x0a, usage: 255, value: 255, start: 0, end: draftSteps(d, 'rhythm', 'introA') * STEP_TICKS }, ...headers(d, end)];
  let start = 0;
  for (const [section, param] of ORDER) {
    const length = draftSteps(d, 'rhythm', section) * STEP_TICKS, until = start + length;
    if (section !== 'introA') out.push({ type: 2, param, usage: 255, value: 255, start, end: until });
    const events = eventsOf(d, 'rhythm', section);
    out.push(...events.map(e => eventRecord(e, start, until)));
    start = until;
  }
  out.push({ type: 2, param: 0xfe, usage: 255, value: 255, start: end, end });
  return sortRecords(out);
}
export function patternRecords(d: Draft, track: 'part1' | 'part2', pattern: 'pick' | 'strum'): ResourceRecord[] {
  const end = draftSteps(d, track, pattern) * STEP_TICKS, half = patternMarkerTicks(d.meter);
  const out: ResourceRecord[] = [{ type: 5, param: 0xf0, usage: 255, value: 255, start: 0, end: Math.min(half, end) }, ...headers(d, end).slice(0, 2), {type:4,param:64,usage:0x16,value:0,start:0,end}];
  // note18 is derived by the firmware from 0/2: the captured RHY does not contain pick-noise rows.
  for (const e of eventsOf(d, track, pattern).filter(e => e.voice !== 'pick')) {
    const shifted = { ...e, tick: e.tick + (e.gap ?? 0) * 14 * d.bpm * 480 / 60_000 };
    out.push(eventRecord(shifted, 0, end, 0x16));
  }
  for (let tick = half; tick < end; tick += half) out.push({ type: 5, param: 0xf0, usage: 255, value: 255, start: tick, end: Math.min(tick + half, end) });
  out.push({ type: 5, param: 0xfe, usage: 255, value: 255, start: end, end });
  return sortRecords(out);
}
/** Empty RHY keeps real marker/meta records; 4/4 retains the captured 60-byte file. */
export function emptyPattern(d: Draft): ResourceRecord[] {
  const end = d.meter[0] * 4 / d.meter[1] * 480, half = patternMarkerTicks(d.meter);
  const out: ResourceRecord[] = [...headers(d, end).slice(0, 2)];
  for (let tick = 0; tick < end; tick += half) out.push({ type: 5, param: 0xf0, usage: 255, value: 255, start: tick, end: Math.min(tick + half, end) });
  out.push({ type: 5, param: 0xfe, usage: 255, value: 255, start: end, end });
  return sortRecords(out);
}
export function rhythmUpload(kind: CreationKind, kid: number, records: ResourceRecord[]): Command[] {
  const bytes = records.flatMap(recordBytes), style = kind === 'style';
  if (!bytes.length || bytes.length > 16_777_216) throw new Error('节奏文件大小无效');
  const control = (action: number) => cmd(3, style ? 0x3d : 0x15, style ? [kid, action] : [0, 3, action]);
  const size = cmd(3, style ? 0x3f : 0x17, style ? [kid, 0, ...le32(bytes.length)] : [0, 3, ...le32(bytes.length)]);
  const out = [control(2), control(0), size];
  for (let offset = 0, ordinal = 0; offset < bytes.length; offset += 256, ordinal++) {
    const head = style ? [kid, ordinal >>> 16 & 255, ordinal >>> 8 & 255, ordinal & 255] : [0, 3, ordinal >>> 8 & 255, ordinal & 255];
    out.push(cmd(3, style ? 0x3e : 0x16, [...head, ...bytes.slice(offset, offset + 256)]));
  }
  out.push(control(1)); return out;
}
/** The firmware refuses a longer rhythm file (ACK 03 at the size command): 500 txt rows for a drum file, and the four part patterns are held to 500 together. */
export const RHY_ROW_LIMIT = 500;
const PART_PATTERNS = [['part1', 'pick'], ['part1', 'strum'], ['part2', 'pick'], ['part2', 'strum']] as const;
export function rhythmRows(d: Draft, kind: CreationKind) {
  const parts = kind === 'style' ? PART_PATTERNS.reduce((n, [track, pattern]) => n + (eventsOf(d, track, pattern).some(e => e.voice !== 'pick') ? patternRecords(d, track, pattern).length : 0), 0) : 0;
  return { drum: drumRecords(d).length, parts };
}
export function rowLimitError(d: Draft, kind: CreationKind): string | null {
  const rows = rhythmRows(d, kind);
  if (rows.drum > RHY_ROW_LIMIT) return `鼓机节奏超过500行上限，当前行数 ${rows.drum}`;
  return rows.parts > RHY_ROW_LIMIT ? `声部节奏超过500行上限，当前行数 ${rows.parts}` : null;
}
const ascii = (s: string) => [...new TextEncoder().encode(s)];
const validTone = (s: string) => /^[A-Z]{2}\d{3}$/.test(s);
/** Select only after the Flash resource session has completed successfully. */
export const savedStyleSelection = (slot: number): Command => cmd(3, 0xe6, [slot]);
/** `localOnly` validates a disc for the local library, where an over-long draft may still be kept and edited. */
export function hardwareCommands(doc: HardwareDocument, slot?: number, localOnly = false): Command[] {
  const { kind, draft: d, cfgId, tone } = doc, style = kind === 'style';
  if (!Number.isInteger(cfgId) || cfgId < 100001 || cfgId > 0x7fffffff) throw new Error('碟片编号无效');
  if (slot !== undefined && (!Number.isInteger(slot) || slot < 1 || slot > 30)) throw new Error('槽位须为1–30');
  if (!Number.isFinite(d.bpm) || d.bpm < 40 || d.bpm > 300) throw new Error('BPM须为40–300');
  if (!validTone(d.tones.drum) || !validTone(d.tones.bass)) throw new Error('鼓或贝斯音质无效');
  const tooLong = localOnly ? null : rowLimitError(d, kind);
  if (tooLong) throw new Error(tooLong);
  const out: Command[] = [];
  if (style) {
    if ((d.tones.part1 && !tone) || (tone && (!validTone(tone.timbre) || tone.fx.length !== 5 || tone.fx.some(b => b.length !== 22)))) throw new Error('请先选择已保存的声部1音色');
    if (!validTone(d.tones.part2Pick) || !validTone(d.tones.part2Strum)) throw new Error('声部2音质无效');
    for (const [id, value] of [[0x30, tone?.timbre ?? EMPTY_TONE], [0x32, d.tones.part2Pick], [0x34, d.tones.part2Strum], [0x36, d.tones.drum], [0x38, d.tones.bass]] as const)
      out.push(cmd(3, id, id <= 0x34 ? [1, 255, ...ascii(value)] : ascii(value)));
    for (const [kid, track, pattern] of [[14, 'part1', 'pick'], [15, 'part1', 'strum'], [16, 'part2', 'pick'], [17, 'part2', 'strum']] as const) {
      const timbre = track === 'part1' ? tone?.timbre ?? EMPTY_TONE : pattern === 'pick' ? d.tones.part2Pick : d.tones.part2Strum;
      const empty = timbre === EMPTY_TONE || !eventsOf(d,track,pattern).some(e => e.voice !== 'pick');
      out.push(...rhythmUpload('style', kid, empty ? emptyPattern(d) : patternRecords(d, track, pattern)));
    }
    out.push(...rhythmUpload('style', 18, drumRecords(d)));
    if (tone && tone.timbre !== EMPTY_TONE) out.push(...tone.fx.map(bytes => cmd(3, 0x3a, [...bytes])));
  } else {
    out.push(cmd(3, 0x12, [0, 0, ...ascii(d.tones.drum)]));
    if (d.bassResend) out.push(cmd(3, 0x12, [0, 1, ...ascii(d.tones.bass)]));
    out.push(...rhythmUpload('drum', 3, drumRecords(d)));
  }
  out.push(cmd(3, style ? 0xe8 : 0xe3, [0, ...resourceName(doc.nameZh)]), cmd(0x12, style ? 0x52 : 0x50, [0, ...resourceName(doc.nameEn)]));
  out.push(cmd(0x12, style ? 0x12 : 0x14, [0, ...le32(cfgId)]));
  if (slot !== undefined) out.push(cmd(3, style ? 0xe5 : 0xe0, [slot]));
  return out;
}
