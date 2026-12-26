import { TIMBRES } from '@/config/timbres';

export type PresetLibrary = 'fx' | 'tone';
export function validTimbre(value: unknown): value is string {
  return typeof value === 'string' && TIMBRES.some(t => t.code === value);
}
/** FX libraries cannot carry a tone command, including imported legacy scripts. */
export function presetToneCommand(library: PresetLibrary, timbre: unknown): string | null {
  return library === 'tone' && validTimbre(timbre) ? `cmd_set_tone ${timbre}` : null;
}
/** Empty slots are OFF, occupied slots retain their physical bypass. */
export function presetEnables(order: number[], bypassed: Record<number, boolean>, count = 5): boolean[] {
  return Array.from({ length: count }, (_, slot) => !!order[slot] && !bypassed[slot]);
}

/** Tone presets shipped with the app: a timbre with an empty effects chain. */
export const TONE_SEEDS = [
  { name: '拨片木吉他', timbre: 'GA000' },
  { name: '钢琴', timbre: 'KA000' },
] as const;
export type TonePresetSeed = { name: string; timbre: string; savedAt: 0; tile1Order: number[]; paramValues: Record<string, number[]> };
/**
 * One-time start of the tone library: drops the entries `legacy` marks (old automatic copies of the
 * effects presets), adds the shipped tones that are missing, and keeps everything else the user saved.
 */
export function seedToneLibrary<T extends { name: string }>(list: T[], legacy: (preset: T) => boolean = () => false): (T | TonePresetSeed)[] {
  const kept = list.filter(p => !legacy(p));
  const names = new Set(kept.map(p => p.name));
  const seeds: TonePresetSeed[] = TONE_SEEDS.filter(seed => !names.has(seed.name)).map(seed => ({ name: seed.name, timbre: seed.timbre, savedAt: 0, tile1Order: [], paramValues: {} }));
  return [...kept, ...seeds].sort((x, y) => x.name.localeCompare(y.name));
}
