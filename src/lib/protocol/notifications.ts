import type { Frame } from './frame';
import { parseBpm, parseMusicMode, type GuitarSettings } from './guitarSettings';
import type { Command } from './xmos';

const signed = (v: number) => v >= 128 ? v - 256 : v;
/** Strip an optional leading inst_id 0 so 1-byte and [inst, value] reports decode the same. */
const body = (p: Uint8Array) => p.length >= 2 && p[0] === 0 ? p.subarray(1) : p;

/** Decode guitar reports by OP/CMD only; ACKs of host writes use other CMDs and never match here. */
export function notificationPatch(f: Pick<Frame, 'op' | 'cmd' | 'payload'> & { flags?: number }): Partial<GuitarSettings> | null {
  const p = f.payload;
  if ((f.op === 3 && f.cmd === 0x92) || (f.op === 0x11 && f.cmd === 0x11)) {
    const bpm = parseBpm(p) ?? (p.length === 3 && p[0] === 0 ? parseBpm(p.subarray(1)) : null);
    return bpm === null ? null : { bpm };
  }
  if ((f.op === 3 && f.cmd === 0x95) || (f.op === 0x11 && f.cmd === 0x13)) {
    let capo: number | null = null;
    if (p.length === 1) capo = signed(p[0] ?? 0);
    else if (p.length === 2 && p[0] === 0) capo = signed(p[1] ?? 0);           // [inst_id, int8]
    else if (p.length === 2 && (p[1] === 0 || p[1] === 0xFF)) capo = signed(p[0] ?? 0); // int16 LE
    return capo !== null && capo >= -12 && capo <= 12 ? { capo } : null;
  }
  // CMD_STRING_FORCE_RESPONSE_EVENT: the guitar's own three-step force setting (0 light, 1 normal, 2 heavy).
  if (f.op === 3 && f.cmd === 0xDA) {
    const value = body(p);
    return value.length === 1 && value[0] !== undefined && value[0] <= 2 ? { sensitivity: value[0] } : null;
  }
  if (f.op === 3 && f.cmd === 0x9E) {
    const musicMode = parseMusicMode(body(p)); return musicMode === null ? null : { musicMode };
  }
  if (f.op === 3 && (f.cmd === 0x98 || f.cmd === 0x9B)) {
    const value = parseMusicMode(body(p));
    return value === 0 || value === 1 ? (f.cmd === 0x98 ? {leftMode:value} : {rightMode:value}) : null;
  }
  // SET/GET IDs are not general reports. Only unsolicited, non-reply chord-mode messages qualify.
  if (f.op === 3 && (f.cmd === 0x82 || f.cmd === 0x83) && ((f.flags ?? 0) & 0x80) === 0 && p.length === 2 && p[0] === 0 && (p[1] === 0 || p[1] === 1)) {
    return {chordMode:p[1]};
  }
  if (f.op === 0x12 && f.cmd === 5 && p.length === 3 && p[0] === 0 && (p[1] === 0 || p[1] === 1) && (p[2] === 0 || p[2] === 1)) {
    // STRUM is the independent drum controlled by PEDAL_CMD.drum; PICK is AudioStyle.
    return { drum: p[2] === 1, drumType: p[1] };
  }
  if (f.op === 3 && (f.cmd === 0xe2 || f.cmd === 0xe7) && p.length === 69) {
    const name = (start: number) => new TextDecoder().decode(p.subarray(start, start + 32)).split('\0')[0]?.trim() ?? '';
    const cfgId = new DataView(p.buffer, p.byteOffset + 1, 4).getUint32(0, true);
    return { resource: { kind: f.cmd === 0xe2 ? 'drum' : 'style', slot: p[0]!, cfgId, nameZh: name(5), nameEn: name(37) } };
  }
  if (f.op === 3 && f.cmd === 0xEC && p.length >= 1) {
    const toneSlot = p[0];
    if (toneSlot === undefined || toneSlot < 1 || toneSlot > 20) return null;
    if (p.length !== 69) return {toneSlot}; // Keep legacy slot-only reports compatible.
    const name = (start:number) => new TextDecoder().decode(p.subarray(start,start+32)).split('\0')[0]?.trim() ?? '';
    return {toneSlot, toneCfgId:Array.from(p.subarray(1,5),b=>b.toString(16).padStart(2,'0').toUpperCase()).join(''), toneNameZh:name(5), toneNameEn:name(37)};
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
  if (c.cmd === 0x43 && p.length === 1 && (p[0] === 0 || p[0] === 1)) return {drum:p[0] === 1,drumType:0};
  if ((c.cmd === 0x10 || c.cmd === 0xB0) && p.length === 2 && p[0] === 0 && (p[1] === 0 || p[1] === 1)) return c.cmd === 0x10 ? {drum:p[1] === 1} : {dual:p[1] === 1};
  if (c.cmd === 0xEB && p.length === 1 && p[0] !== undefined && p[0] >= 1 && p[0] <= 20) return {toneSlot:p[0]};
  return null;
}
