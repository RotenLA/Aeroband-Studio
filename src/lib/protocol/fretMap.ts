import type { Frame } from './frame';
/** Workbook APP_SYNC_FRET_MAP_EVENT: six 9-byte maps, low nibble = odd fret, followed by tap. */
export type FretMap = { strings: number[][]; tap: number };
export function parseFretMap(f: Pick<Frame, 'op' | 'cmd' | 'payload'>): FretMap | null {
  if (f.op !== 0x11 || f.cmd !== 3 || f.payload.length !== 55) return null;
  return { strings: Array.from({ length: 6 }, (_, string) => Array.from({ length: 17 }, (_, fret) =>
    ((f.payload[string * 9 + Math.floor(fret / 2)] ?? 0) >> (fret % 2 * 4)) & 15)), tap: f.payload[54] ?? 0 };
}
/** Physical positions only: transpose, capo and MIDI never enter this lookup. */
export function heldChordSlots(map: FretMap | null, mode: number | null): number[] {
  if (!map || (mode !== 0 && mode !== 1)) return [];
  const slots = new Set<number>();
  map.strings.forEach((frets, string) => frets.slice(0, 7).forEach((value, fret) => {
    if (value > 0) slots.add(fret + (mode === 1 && string < 3 ? 7 : 0));
  }));
  return [...slots].sort((a, b) => a - b);
}
