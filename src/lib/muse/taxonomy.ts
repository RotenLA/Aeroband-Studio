// Shared taxonomy: styles, tempo bands, time signatures, play types.

export interface StyleDef {
  id: string;
  cn: string;
  en: string;
}

export interface TempoBand {
  id: number;
  cn: string;
  en: string;
  min: number;
  max: number;
}

export interface TimeSigDef {
  id: string;
  num: number;
  den: number;
  label: string; // 4/4
  file: string; // 44
}

export interface PlayTypeDef {
  id: string;
  cn: string;
  en: string;
  enabled: boolean;
}

export const STYLES: StyleDef[] = [
  { id: "pop", cn: "流行", en: "Pop" },
  { id: "folk", cn: "民谣", en: "Folk" },
  { id: "rock", cn: "摇滚", en: "Rock" },
  { id: "funk", cn: "放克", en: "Funk" },
  { id: "jazz", cn: "爵士", en: "Jazz" },
  { id: "blues", cn: "布鲁斯", en: "Blues" },
  { id: "edm", cn: "电子", en: "EDM" },
  { id: "world", cn: "世界", en: "World" },
];

export const TEMPO_BANDS: TempoBand[] = [
  { id: 1, cn: "舒缓", en: "Slow", min: 40, max: 99 },
  { id: 2, cn: "放松", en: "Relax", min: 70, max: 129 },
  { id: 3, cn: "轻快", en: "Moderate", min: 100, max: 159 },
  { id: 4, cn: "活力", en: "Upbeat", min: 130, max: 189 },
  { id: 5, cn: "快速", en: "Fast", min: 160, max: 219 },
  { id: 6, cn: "急促", en: "Rapid", min: 190, max: 240 },
];

export const TIME_SIGS: TimeSigDef[] = [
  { id: "24", num: 2, den: 4, label: "2/4", file: "24" },
  { id: "34", num: 3, den: 4, label: "3/4", file: "34" },
  { id: "44", num: 4, den: 4, label: "4/4", file: "44" },
  { id: "68", num: 6, den: 8, label: "6/8", file: "68" },
];

/** Extra meters only offered by the realtime card's variable-meter mode. */
export const EXTRA_TIME_SIGS: TimeSigDef[] = [
  { id: "54", num: 5, den: 4, label: "5/4", file: "54" },
  { id: "64", num: 6, den: 4, label: "6/4", file: "64" },
  { id: "38", num: 3, den: 8, label: "3/8", file: "38" },
  { id: "78", num: 7, den: 8, label: "7/8", file: "78" },
  { id: "98", num: 9, den: 8, label: "9/8", file: "98" },
];

/** All meters selectable per bar in the realtime card (ordered for the UI). */
export const REALTIME_TIME_SIGS: TimeSigDef[] = [
  TIME_SIGS[0]!, // 2/4
  TIME_SIGS[1]!, // 3/4
  TIME_SIGS[2]!, // 4/4
  EXTRA_TIME_SIGS[0]!, // 5/4
  EXTRA_TIME_SIGS[1]!, // 6/4
  EXTRA_TIME_SIGS[2]!, // 3/8
  TIME_SIGS[3]!, // 6/8
  EXTRA_TIME_SIGS[3]!, // 7/8
  EXTRA_TIME_SIGS[4]!, // 9/8
];

export const PLAY_TYPES: PlayTypeDef[] = [
  { id: "broken", cn: "分解", en: "Broken", enabled: true },
  { id: "block", cn: "柱式", en: "Block", enabled: true },
  { id: "strum", cn: "扫弦", en: "Strum", enabled: true },
  { id: "arp", cn: "琶音", en: "ARP", enabled: true },
];

/** Piano: 分解 / 柱式 / 琶音. Guitar: 分解 / 扫弦 / 琶音. Bass: 琶音 only. */
export const PIANO_PLAY_TYPE_IDS = ["broken", "block", "arp"] as const;
export const GUITAR_PLAY_TYPE_IDS = ["broken", "strum", "arp"] as const;

export const ACTIVE_PLAY_TYPES = PLAY_TYPES.filter((p) =>
  (PIANO_PLAY_TYPE_IDS as readonly string[]).includes(p.id),
);
export const GUITAR_PLAY_TYPES = PLAY_TYPES.filter((p) =>
  (GUITAR_PLAY_TYPE_IDS as readonly string[]).includes(p.id),
);


/** Number of variations generated per (style, playType, tempo, timeSig). */
export const VARIATIONS_PER_COMBO = 5;

export const PPQ = 480;

export const VELOCITY_MIN = 22;
export const VELOCITY_MAX = 108;

export function styleById(id: string) {
  return STYLES.find((s) => s.id === id)!;
}
export function tempoById(id: number) {
  return TEMPO_BANDS.find((t) => t.id === id)!;
}
export function timeSigById(id: string) {
  return (
    TIME_SIGS.find((t) => t.id === id) ??
    EXTRA_TIME_SIGS.find((t) => t.id === id) ??
    TIME_SIGS[2]!
  );
}
export function playTypeById(id: string) {
  return PLAY_TYPES.find((p) => p.id === id)!;
}

/** RHY_KEY_流行01_分解_舒缓_34 */
export function buildFileName(params: {
  styleId: string;
  playTypeId: string;
  tempoId: number;
  timeSigId: string;
  index: number;
}): string {
  const style = styleById(params.styleId);
  const play = playTypeById(params.playTypeId);
  const tempo = tempoById(params.tempoId);
  const sig = timeSigById(params.timeSigId);
  const num = String(params.index).padStart(2, "0");
  return `RHY_KEY_${style.cn}${num}_${play.cn}_${tempo.cn}_${sig.file}`;
}

/** DRUM_流行01_舒缓_34 */
export function buildDrumFileName(params: {
  styleId: string;
  tempoId: number;
  timeSigId: string;
  index: number;
}): string {
  const style = styleById(params.styleId);
  const tempo = tempoById(params.tempoId);
  const sig = timeSigById(params.timeSigId);
  const num = String(params.index).padStart(2, "0");
  return `DRUM_${style.cn}${num}_${tempo.cn}_${sig.file}`;
}

/** RHY_BASS_流行01_琶音_舒缓_44 */
export function buildBassFileName(params: {
  styleId: string;
  tempoId: number;
  timeSigId: string;
  index: number;
}): string {
  const style = styleById(params.styleId);
  const tempo = tempoById(params.tempoId);
  const sig = timeSigById(params.timeSigId);
  const num = String(params.index).padStart(2, "0");
  return `RHY_BASS_${style.cn}${num}_${playTypeById(BASS_PLAY_TYPE_ID).cn}_${tempo.cn}_${sig.file}`;
}

/** Bass mode only ever uses ARP (琶音). */
export const BASS_PLAY_TYPE_ID = "arp";

export type GenMode = "piano" | "drum" | "bass" | "guitar";


/** RHY_GUITAR_摇滚01_扫弦_轻快_44 */
export function buildGuitarFileName(params: {
  styleId: string;
  playTypeId: string;
  tempoId: number;
  timeSigId: string;
  index: number;
}): string {
  const style = styleById(params.styleId);
  const play = playTypeById(params.playTypeId);
  const tempo = tempoById(params.tempoId);
  const sig = timeSigById(params.timeSigId);
  const num = String(params.index).padStart(2, "0");
  return `RHY_GUITAR_${style.cn}${num}_${play.cn}_${tempo.cn}_${sig.file}`;
}

/** Fixed 0-based MIDI channels per part: guitar 16, piano 12, bass 11, drums 10. */
export const PART_CHANNEL = { guitar: 15, piano: 11, bass: 10, drums: 9 } as const;

/** Guitar always goes out on MIDI channel 16 (index 15). */
export const GUITAR_CHANNEL = PART_CHANNEL.guitar;

export function playTypesFor(mode: GenMode): PlayTypeDef[] {
  if (mode === "guitar") return GUITAR_PLAY_TYPES;
  if (mode === "bass") return PLAY_TYPES.filter((p) => p.id === BASS_PLAY_TYPE_ID);
  if (mode === "drum") return [];
  return ACTIVE_PLAY_TYPES;
}
