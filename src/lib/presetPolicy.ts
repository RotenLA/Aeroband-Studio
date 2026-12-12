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