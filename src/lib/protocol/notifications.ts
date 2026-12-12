import type { Frame } from './frame';
import { parseBpm, parseMusicMode, type GuitarSettings } from './guitarSettings';
import type { Command } from './xmos';

/** Decode only documented events; ACKs and delayed GET replies are never state updates. */
export function notificationPatch(f: Pick<Frame, 'op' | 'cmd' | 'payload'>): Partial<GuitarSettings> | null {
  const p = f.payload;
  if ((f.op === 3 && f.cmd === 0x92) || (f.op === 0x11 && f.cmd === 0x11)) {
    const bpm = parseBpm(p); return bpm === null ? null : { bpm };
  }
  if (f.op === 3 && f.cmd === 0x95 && p.length === 1) {
    const raw = p[0]; if (raw === undefined) return null;
    const capo = raw >= 128 ? raw - 256 : raw;
    return capo >= -12 && capo <= 12 ? { capo } : null;
  }
  if (f.op === 3 && f.cmd === 0x9E) {
    const musicMode = parseMusicMode(p); return musicMode === null ? null : { musicMode };
  }
  if (f.op === 0x12 && f.cmd === 5 && p.length === 3 && p[0] === 0 && (p[1] === 0 || p[1] === 1) && (p[2] === 0 || p[2] === 1)) {
    // STRUM is the independent drum controlled by PEDAL_CMD.drum; PICK is AudioStyle.
    return p[1] === 1 ? { drum: p[2] === 1 } : null;
  }
  if (f.op === 3 && f.cmd === 0xEC && p.length >= 5) {
    const toneSlot = p[0];
    return toneSlot !== undefined && toneSlot >= 1 && toneSlot <= 20 ? { toneSlot } : null;
  }
  return null;
}

/** Apply locally initiated writes only after their ACK; refresh commands do not alter state. */
export function acknowledgedPatch(c: Command): Partial<GuitarSettings> | null {
  if (c.read || (c.op ?? 3) !== 3) return null;
  const p = c.payload;
  if (c.cmd === 0x90) return notificationPatch({op:3,cmd:0x92,payload:p});
  if (c.cmd === 0x93) return notificationPatch({op:3,cmd:0x95,payload:p});
  if (c.cmd === 0x9C) return notificationPatch({op:3,cmd:0x9E,payload:p});
  if ((c.cmd === 0x10 || c.cmd === 0xB0) && p.length === 2 && p[0] === 0 && (p[1] === 0 || p[1] === 1)) return c.cmd === 0x10 ? {drum:p[1] === 1} : {dual:p[1] === 1};
  if (c.cmd === 0xEB && p.length === 1 && p[0] !== undefined && p[0] >= 1 && p[0] <= 20) return {toneSlot:p[0]};
  return null;
}
