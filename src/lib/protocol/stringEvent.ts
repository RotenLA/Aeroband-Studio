import type { Frame } from './frame';

export type StringEvent =
  | { kind: 'pluck'; string: number; velocity: number }
  | { kind: 'strum'; fret: number; action: 0 | 1 | 2 };
export type StringPulse = StringEvent & { sequence: number };

/** V6 OP11/CMD15 and CMD16 only; CMD16 contains no velocity. */
export function parseStringEvent(f: Pick<Frame, 'op' | 'cmd' | 'payload'>): StringEvent | null {
  if (f.op !== 0x11 || f.payload.length !== 2) return null;
  const id = f.payload[0] ?? 0, value = f.payload[1] ?? 0;
  // Firmware owner confirmed physical strings 1 through 6.
  if (f.cmd === 0x15 && id >= 1 && id <= 6) return { kind: 'pluck', string: id, velocity: value };
  if (f.cmd === 0x16 && id <= 17 && (value === 0 || value === 1 || value === 2)) {
    return { kind: 'strum', fret: id, action: value };
  }
  return null;
}