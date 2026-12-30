/**
 * In beginner mode the guitar plays style-pack part 1 (its timbre 0x31 + FX slots 0x3B), not the manual chain,
 * so the home tone card shows that instead. Read-only: nothing here writes to the guitar.
 */
import { reconcileDevice, type EditorSyncState } from '@/lib/deviceSync';
import { parseToneRead } from '@/lib/protocol/guitarSettings';
import { tryParseSlotRead, type Command } from '@/lib/protocol/xmos';

/** `fx` rows are the five 22-byte slot payloads: slot, algorithm, 20 parameters. */
export type Part1Tone = { timbre: string; fx: number[][] };
const SLOTS = [0, 1, 2, 3, 4] as const;
const get = (cmd: number, index: number): Command => ({ cmd, payload: Uint8Array.of(index), read: true });
const row = (slot: number, algo: number, values: ArrayLike<number>) => [slot, algo, ...Array.from({ length: 20 }, (_, i) => values[i] ?? 0)];

/** Null when the guitar does not answer with a tone (bare ACK or another format). */
export async function readStylePart1(query: (command: Command) => Promise<Uint8Array>): Promise<Part1Tone | null> {
  const timbre = parseToneRead(await query(get(0x31, 0)));
  if (!timbre) return null;
  const fx: number[][] = [];
  for (const slot of SLOTS) {
    const read = tryParseSlotRead(0, slot, Array.from(await query(get(0x3b, slot))));
    if (!read) return null;
    fx.push(row(slot, read.algo, read.values));
  }
  return { timbre, fx };
}
export const samePart1 = (a: Part1Tone, b: Part1Tone) => a.timbre === b.timbre
  && SLOTS.every(s => { const x = a.fx[s], y = b.fx[s]; return (x?.[1] ?? 0) === (y?.[1] ?? 0) && (!x?.[1] || x.every((v, i) => v === y?.[i])); });
/** The chain the card draws; an empty part 1 draws five empty slots. */
export function part1Chain(tone: Part1Tone | null): EditorSyncState {
  const slots = (tone?.fx ?? []).map(b => ({ slot: b[0] ?? 0, algo: b[1] ?? 0, values: b.slice(2), enabled: !!b[1] }));
  return reconcileDevice({ tiles: [{ tile: 0, algos: slots.map(s => s.algo), slots }], gains: {}, mutes: {} },
    { order: [], active: {}, params: {}, bypassed: {}, bus: [false, false, false] }).state;
}
