import type { Command } from './protocol/xmos';
export type ToneSlotInfo = { slot: number; cfgId: string };
/** Workbook Music extension 0x1C: UUID only, not a slot name or tone code. */
export function toneSlotRead(slot: number): Command {
  if (!Number.isInteger(slot) || slot < 1 || slot > 20) throw new Error('音色槽必须为1~20');
  return { op: 0x12, cmd: 0x1c, payload: new Uint8Array([slot]), read: true, flags: 0x40 };
}
export function parseToneSlot(slot: number, bytes: number[]): ToneSlotInfo | null {
  if (bytes.length !== 5 || bytes[0] !== slot) return null;
  return { slot, cfgId: bytes.slice(1).map(b => b.toString(16).padStart(2, '0').toUpperCase()).join('') };
}
