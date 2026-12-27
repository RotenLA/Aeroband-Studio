/** Offline desktop-owned disc documents. Browser preview is session-only; it never sends the owner's material to a service. */
import data from '@/data/drumDiscs.json';
import bass from '@/data/bassTracks.json';
import { createDraft, cellKey, draftSteps, drumLaneFor, METERS, SECTIONS, type Draft, type CreationKind, type Cell } from './creation';
import { STEP_TICKS, type RhythmEvent } from './creationRhythm';
import { VINYL_STYLES } from './vinyl';
import { hasNativeHost, nativeCall } from './nativeSerial';
import type { HardwareTone } from './creationHardware';
import { generateFret } from './creationGenerate';

export type DiscDocument = { version: 1; cfgId: number; kind: CreationKind; number: number; nameZh: string; nameEn: string; draft: Draft; tone: { timbre: string; fx: number[][] } | null; builtin?: { style: number; disc: number } };
export const CFG_BASE = 150000; // first builtin = 100001 + 50000
const LEGACY_CFG_BASE = 0x40000000;
/** Same app identity under the smaller namespace; official IDs never match this alias. */
export function canonicalCfgId(id: number): number {
  return id >= LEGACY_CFG_BASE && id <= 0x7fffffff ? CFG_BASE + id - LEGACY_CFG_BASE : id;
}
export const STYLE_EN = ['Pop', 'Rock', 'Folk', 'Jazz', 'Blues', 'Fusion', 'Funk', 'Latin', 'BossaNova', 'Electronic'];
export function discNames(d: Draft, number: number) { return { nameZh: d.name.trim() || `${VINYL_STYLES[d.style] ?? '流行'}${String(number).padStart(2, '0')}`, nameEn: d.name.trim() || `${STYLE_EN[d.style] ?? 'Pop'}${String(number).padStart(2, '0')}` }; }
export function builtinDisc(style: number, disc: number): DiscDocument | null {
  const src = data.styles[style]?.discs[disc]; if (!src || !METERS.some(m => m[0] === src.ts[0] && m[1] === src.ts[1])) return null;
  const d: Draft = { ...createDraft(), style, bpm: src.bpm, meter: [src.ts[0]!, src.ts[1]!], bassResend: true, sourceRhythm: {} };
  const bs = (bass as unknown as { sections: Record<string, { beats: number; notes: number[][] }> }[][])[style]?.[disc]?.sections;
  for (const spec of SECTIONS) {
    const section = (src.sections as unknown as Record<string, { beats: number; notes: number[][] }>)[spec.id]; if (!section) continue;
    if (spec.loop) d.loopBars[spec.id as 'verse' | 'chorus' | 'bridge'] = section.beats / (d.meter[0] * 4 / d.meter[1]) >= 8 ? 8 : 4;
    const events: RhythmEvent[] = section.notes.map(n => ({ voice: 'drum', tick: n[0]!, note: n[1]!, velocity: n[2]!, duration: 110 }));
    const bSection = bs?.[spec.id] ?? (spec.id === 'fill' || spec.id === 'introA' || spec.id === 'introB' || spec.id === 'outro' ? bs?.['verse'] : undefined);
    const steps = draftSteps(d, 'rhythm', spec.id), end = steps * STEP_TICKS;
    for (const n of bSection?.notes ?? []) if (n[0]! < end) events.push({ voice: 'bass', tick: n[0]!, note: n[1]! + 3, velocity: Math.max(49, Math.min(110, n[2]!)), duration: Math.min(n[3]!, end - n[0]!) });
    const cell: Cell = {};
    for (const e of events) {
      const barSteps = steps / 2;
      // A late first-bar hit must not round into the dedicated closing beat. Raw source events stay untouched.
      const gridStep = spec.id === 'outro' && e.voice === 'drum' && e.tick < barSteps * STEP_TICKS
        ? Math.min(barSteps - 1, Math.round(e.tick / STEP_TICKS)) : Math.round(e.tick / STEP_TICKS);
      const i = Math.min(steps - 1, Math.max(0, gridStep)), id = e.voice === 'drum'
        ? (spec.id === 'outro' && e.tick >= barSteps * STEP_TICKS ? drumLaneFor(e.note) ?? `d${e.note}` : `d${e.note}`) : 'bass';
      const row = cell[id] ??= Array(steps).fill(0); row[i] = e.voice === 'drum' ? e.velocity : Math.max(1, Math.ceil(e.duration / STEP_TICKS));
      if (e.voice === 'bass') { (cell['bassVel'] ??= Array(steps).fill(0))[i] = e.velocity; (cell['bassPitch'] ??= Array(steps).fill(0))[i] = e.note; }
    }
    const key = cellKey('rhythm', spec.id); d.cells[key] = cell; d.sourceRhythm![key] = { signature: JSON.stringify(cell), steps, events };
  }
  const cfgId = CFG_BASE + 1 + style * 100 + disc;
  return { version: 1, cfgId, kind: 'drum', number: disc + 1, ...discNames(d, disc + 1), draft: d, tone: null, builtin: { style, disc } };
}
/** First beginner arrangements: existing curated 4/4 drums/bass plus the local pick/strum library, not official presets. */
export function builtinStyleDiscs(): DiscDocument[] {
  return [0, 1, 2].flatMap(style => {
    const disc = data.styles[style]?.discs.findIndex(d => d.ts[0] === 4 && d.ts[1] === 4) ?? -1;
    const source = builtinDisc(style, disc);
    if (!source) return [];
    let draft: Draft = { ...source.draft, tones: { ...source.draft.tones, part1: '拨片木吉他', part2Pick: 'KA000', part2Strum: 'KA000' } };
    for (const track of ['part1', 'part2'] as const) draft = generateFret(draft, track, ['pick', 'strum'], style).draft;
    return [{ version: 1 as const, cfgId: CFG_BASE + 5001 + style * 100, kind: 'style' as const, number: 1, ...discNames(draft, 1), draft,
      tone: { timbre: 'GA000', fx: Array.from({ length: 5 }, (_, slot) => [slot, 0, ...Array(20).fill(0)]) } }];
  });
}
export function builtinCatalog(): DiscDocument[] { return [...data.styles.flatMap((s, style) => s.discs.flatMap((_, disc) => { const d = builtinDisc(style, disc); return d ? [d] : []; })), ...builtinStyleDiscs()]; }
/** Display the actual disc name without changing the stored catalog or sharing mutable cells with the editor. */
export function editingDiscDraft(doc: DiscDocument, language: string): Draft {
  const draft = structuredClone(doc.draft);
  if (!draft.name.trim()) draft.name = language === 'en' ? doc.nameEn : doc.nameZh;
  return draft;
}
export function docTone(doc: DiscDocument): HardwareTone | null { return doc.tone ? { timbre: doc.tone.timbre, fx: doc.tone.fx.map(b => Uint8Array.from(b)) } : null; }
export function validateDisc(v: unknown): v is DiscDocument {
  if (!v || typeof v !== 'object') return false;
  const x = v as DiscDocument, d = x.draft;
  if (x.version !== 1 || !Number.isInteger(x.cfgId) || x.cfgId < CFG_BASE || x.cfgId > 0x7fffffff || !['drum', 'style'].includes(x.kind) || !Number.isInteger(x.number) || x.number < 1 || typeof x.nameZh !== 'string' || typeof x.nameEn !== 'string' || !d || !d.cells || !d.tones || !d.partBars || !d.partType || !d.loopBars || !Number.isInteger(d.style) || d.style < 0 || d.style >= 10 || d.bpm < 40 || d.bpm > 300 || !Array.isArray(d.meter) || !METERS.some(m => m[0] === d.meter[0] && m[1] === d.meter[1])) return false;
  return Object.values(d.cells).every(c => c && typeof c === 'object' && Object.values(c).every(r => Array.isArray(r) && r.length <= 256 && r.every(n => Number.isFinite(n) && n >= 0 && n <= 255))) && (!x.tone || (typeof x.tone.timbre === 'string' && Array.isArray(x.tone.fx) && x.tone.fx.length === 5 && x.tone.fx.every(r => r.length === 22 && r.every(n => Number.isInteger(n) && n >= 0 && n <= 255))));
}
let session: DiscDocument[] = [];
export async function readDiscLibrary(): Promise<DiscDocument[]> {
  const result = hasNativeHost() ? await nativeCall('discsRead') : session;
  if (!Array.isArray(result)) throw new Error('本地碟片文件格式无效');
  if (!result.every(validateDisc) || new Set(result.map(x => x.cfgId)).size !== result.length) throw new Error('本地碟片文件包含无效或重复编号，未覆盖原文件');
  const migrated = result.map(x => ({ ...x, cfgId: canonicalCfgId(x.cfgId) }));
  if (new Set(migrated.map(x => x.cfgId)).size !== migrated.length) throw new Error('本地碟片文件包含无效或重复编号，未覆盖原文件');
  session = migrated; return migrated;
}
export async function saveDiscLibrary(docs: DiscDocument[]): Promise<void> {
  if (docs.length > 400 || !docs.every(validateDisc) || new Set(docs.map(x => x.cfgId)).size !== docs.length) throw new Error('本地碟片数据无效或超过400张');
  if (hasNativeHost()) await nativeCall('discsWrite', docs);
  session = docs;
}
/** Editing makes a new identity; an old Flash slot's ID continues to refer to the old content. */
export function newDisc(d: Draft, kind: CreationKind, docs: readonly DiscDocument[], tone: HardwareTone | null): DiscDocument {
  const cfgId = Math.max(CFG_BASE + 10000, ...docs.map(x => canonicalCfgId(x.cfgId))) + 1;
  const number = Math.max(0, ...docs.filter(x => x.kind === kind && x.draft.style === d.style).map(x => x.number)) + 1;
  return { version: 1, cfgId, kind, number, ...discNames(d, number), draft: structuredClone(d), tone: tone ? { timbre: tone.timbre, fx: tone.fx.map(b => [...b]) } : null };
}
