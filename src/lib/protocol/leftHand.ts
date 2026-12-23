// Left-hand tuning over the algorithm-parameter commands (OP 0x0E, 0x1B set/save, 0x1C get), target 01 = left hand.
// Frames are the ones supplied by the algorithm team; values go out 1:1 as the owner asked to try first.
import type { Command } from './xmos';

export const OP_PROD = 0x0E;
const TARGET_LEFT = 1;
export type LeftHand = { echo: number; hammer: number; pull: number };
export const LEFT_HAND_KEYS = ['echo', 'hammer', 'pull'] as const;
export const LEFT_HAND_MIN = 1, LEFT_HAND_MAX = 100;

export const LEFT_HAND_GET: Command = { op: OP_PROD, cmd: 0x1C, payload: new Uint8Array([TARGET_LEFT]), read: true, flags: 0x40 };
/** target, parameter length 6, then echo / hammer-on / pull-off as little-endian uint16. */
export function leftHandSet(p: LeftHand): Command {
  const bytes = LEFT_HAND_KEYS.flatMap(k => {
    const v = p[k];
    if (!Number.isInteger(v) || v < LEFT_HAND_MIN || v > LEFT_HAND_MAX) throw new Error(`左手参数超出范围 ${LEFT_HAND_MIN}~${LEFT_HAND_MAX}`);
    return [v & 255, v >> 8];
  });
  return { op: OP_PROD, cmd: 0x1B, payload: new Uint8Array([TARGET_LEFT, bytes.length, ...bytes]) };
}
/** Parameter length 0 restores the firmware defaults. */
export const LEFT_HAND_RESET: Command = { op: OP_PROD, cmd: 0x1B, payload: new Uint8Array([TARGET_LEFT, 0]) };
/** Reply is target + length + parameter bytes (possibly padded); raw values, null when it is not left-hand data. */
export function parseLeftHand(data: ArrayLike<number>): LeftHand | null {
  if (data.length < 8 || data[0] !== TARGET_LEFT || (data[1] ?? 0) < 6) return null;
  const u16 = (i: number) => (data[i] ?? 0) + (data[i + 1] ?? 0) * 256;
  return { echo: u16(2), hammer: u16(4), pull: u16(6) };
}
export const clampLeftHand = (p: LeftHand): LeftHand => Object.fromEntries(LEFT_HAND_KEYS.map(k => [k, Math.max(LEFT_HAND_MIN, Math.min(LEFT_HAND_MAX, p[k]))])) as LeftHand;
