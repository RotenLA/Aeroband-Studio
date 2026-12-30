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

export type TonePresetSeed = { name: string; savedAt: number; [key: string]: unknown };
/**
 * One-time start of the tone library: drops the entries `legacy` marks (old automatic copies and the
 * previous built-ins), adds the shipped tones that are missing, and keeps everything else the user saved.
 */
export function seedToneLibrary<T extends { name: string }, S extends TonePresetSeed>(list: T[], seeds: readonly S[], legacy: (preset: T) => boolean = () => false): (T | S)[] {
  const kept = list.filter(p => !legacy(p));
  const names = new Set(kept.map(p => p.name));
  return [...kept, ...seeds.filter(seed => !names.has(seed.name))];
}
/** Factory entries first, in the factory sheet's order; the user's own after them by name. */
export function sortPresets<T extends { name: string }>(list: T[], factory: readonly string[]): T[] {
  const rank = (p: T) => { const i = factory.indexOf(p.name); return i < 0 ? factory.length : i; };
  return [...list].sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name));
}
