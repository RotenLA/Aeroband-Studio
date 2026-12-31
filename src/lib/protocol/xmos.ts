// AG02 OP_MUSIC (0x03) mapping. The app keeps its textual descriptors internally;
// SlotMirror turns them into whole-slot writes (xmos_slot_data_t) to the MCU.
export const GAIN_IDS: Record<string, number> = {gain_in_1:1,gain_in_2:2,gain_in_3:3,gain_in_4:4,gain_out_1:5,gain_out_2:6,gain_out_3:7,gain_out_4:8,gain_out_total:9,gain_usb_in:11,gain_link_out_1:12,gain_link_out_2:13};
export const MUTE_IDS: Record<string, number> = {mute_1:14,mute_2:15,mute_3:16,mute_4:17};
export const OP_MUSIC = 0x03, MCU_ID = 0x02, APP_ID = 0x01;
/** APP identity trial requested by the owner; hardware notification compatibility is not yet verified. */
export const SERIAL_HOST_ID = APP_ID;
export const LEGACY_SERIAL_HOST_ID = 0x0B;
export const OP_MUSIC_EXT = 0x12;
export const CMD = {T0_SET:0x22, T0_GET:0x23, T0_REFRESH:0x24, T1_SET:0x70, T1_GET:0x71, GAIN_SET:0x78, GAIN_GET:0x79, T1_REFRESH:0x7C} as const;
export const SLOT_COUNT = [5,3] as const;
export const PARAM_BYTES = 20;
/** Request frames default to 0x40; 0x00 remains available for diagnostic comparisons. */
export type Command = {cmd: number; payload: Uint8Array; read?: boolean; flags?: number; op?: number; source?: number; target?: number};
export const RES_ACTION = {END2:0, START:1, KEEPALIVE:2, END1:3, RESTORE:4} as const;
export const RES_SCENE = {USE:0, AUDITION:1, IMPORT:2} as const;
/** Resource session metadata is runtime-only, never stored in preset JSON. */
export function resourceSession(action: number, sessionId: number, scene: number = RES_SCENE.USE): Command {
  if (!Number.isInteger(action) || action < 0 || action > 4) throw new Error('资源会话动作非法');
  if (!Number.isInteger(sessionId) || sessionId < 1 || sessionId > 255) throw new Error('资源会话ID必须为1~255');
  return {op:OP_MUSIC_EXT,cmd:0x20,payload:new Uint8Array([0,action,scene,sessionId])};
}
/** Fixed 32-byte, zero-padded name field after inst 0, as in the firmware STORE log. */
function nameField(text: string, ascii: boolean): Uint8Array {
  const bytes = ascii ? Uint8Array.from(text, c => c.charCodeAt(0) & 0x7f) : new TextEncoder().encode(text);
  if (bytes.length > 32) throw new Error('名称超过32字节');
  const out = new Uint8Array(33); out.set(bytes, 1); return out;
}
/** STORE to guitar (IMPORT scene): Chinese name 0x03/0xED, English name 0x12/0x54, save 0x03/0xEA with 0-based preset id. */
export const presetNameZh = (name: string): Command => ({cmd:0xED,payload:nameField(name,false)});
export const presetNameEn = (name: string): Command => {
  if (/[^\x20-\x7e]/.test(name)) throw new Error('英文名只能包含英文字符');
  return {op:OP_MUSIC_EXT,cmd:0x54,payload:nameField(name,true)};
};
export const STORE_SLOT_COUNT = 20;
export function saveToFlash(slot: number): Command {
  if (!Number.isInteger(slot) || slot < 1 || slot > STORE_SLOT_COUNT) throw new Error('音色槽必须为1~20');
  return {cmd:0xEA,payload:new Uint8Array([slot])};
}
export const RESOURCE_SESSION_GET: Command = {op:OP_MUSIC_EXT,cmd:0x21,payload:new Uint8Array([0]),read:true};
export type DeviceSnapshot = { tiles: {tile:0|1; algos:number[]; slots:{slot:number;algo:number;values:number[];enabled:boolean;unread?:boolean}[]}[]; gains:Record<string,number>; mutes:Record<string,boolean>; musicMode?:number; tone?:string; presetName?:string; bpm?:number; capo?:number; drum?:boolean; dual?:boolean; leftMode?:number; rightMode?:number };

const u8 = (v: number[]) => { if (v.some(x => !Number.isInteger(x) || x < 0 || x > 255)) throw new Error('参数必须为uint8'); return v; };
/** xmos_slot_data_t: u32 LE algo id + 20 param bytes (zero padded). */
export function slotData(algo: number, values: number[]): number[] {
  if (values.length > PARAM_BYTES) throw new Error(`参数超过${PARAM_BYTES}字节`);
  u8(values);
  const data = Array<number>(PARAM_BYTES).fill(0); values.forEach((v,i)=>{data[i]=v;});
  return [algo & 255, (algo >> 8) & 255, (algo >> 16) & 255, (algo >>> 24) & 255, ...data];
}
/** Tile 0 TIMBRE FX slot: u8 algo id + 20 param bytes (22-byte 0x22 payload incl. slot_idx), per firmware log. */
export function timbreSlotData(algo: number, values: number[]): number[] {
  if (values.length > PARAM_BYTES) throw new Error(`参数超过${PARAM_BYTES}字节`);
  u8(values);
  const data = Array<number>(PARAM_BYTES).fill(0); values.forEach((v,i)=>{data[i]=v;});
  return [algo & 255, ...data];
}
/** CMD_TIMBRE_SET_TONE 0x20 (OP 0x03): payload 01 FF + ASCII tone name, e.g. SN001. */
export const DEFAULT_TONE = 'SN001';
export function setTone(name = DEFAULT_TONE): Command {
  return {cmd:0x20,payload:new Uint8Array([0x01,0xFF,...Array.from(name).map(c=>c.charCodeAt(0)&255)])};
}
/** Tile 0 is always the original 25-byte TIMBRE command; Tile 1 uses ACC. */
const head = (tile: 0|1, slot: number) => tile === 0 ? [slot] : [0,1,slot];
export function slotWrite(tile: 0|1, slot: number, algo: number, values: number[]): Command {
  if (slot < 0 || slot >= SLOT_COUNT[tile]) throw new Error('槽位非法');
  return {cmd: tile === 1 ? CMD.T1_SET : CMD.T0_SET, payload: new Uint8Array([...head(tile,slot), ...(tile===0?timbreSlotData(algo, values):slotData(algo, values))])};
}
export const slotRead = (tile: 0|1, slot: number): Command => ({cmd: tile === 1 ? CMD.T1_GET : CMD.T0_GET, payload: new Uint8Array(head(tile,slot)), read: true});
/** TIMBRE_KID_FX_SLOT_0 = 3: firmware only pushes a Tile 0 slot to XMOS (params + enable) when refreshed with kid 3+slot. */
export const TIMBRE_KID_FX_SLOT_0 = 3;
export const refresh = (tile: 0|1, slot = 0): Command => tile === 1
  ? {cmd:CMD.T1_REFRESH,payload:new Uint8Array([0,0])}
  : {cmd:CMD.T0_REFRESH,payload:new Uint8Array([TIMBRE_KID_FX_SLOT_0 + slot])};
/** 0x79 reply is inst_id + id + gain; a bare 1-byte status (e.g. 00) means the firmware has no value to report: null, not an error. */
export function parseGainRead(id: number, row: number[]): number | null {
  if(row.length===4 && row[0]===0 && row[1]===0 && row[2]===id && row[3]!==undefined && row[3]<=127) return row[3];
  const g = row[2];
  if (row.length === 3 && row[1] === id && g !== undefined && g <= 127) return g;
  return null;
}
const padParams = (v: number[]) => [...v, ...Array<number>(Math.max(0, PARAM_BYTES - v.length)).fill(0)];
/** XMOS direct domain (official simulator page 0x04, receiver 0x0A): read [tile, slot] → [tile, slot, algo, data...]. */
export const XMOS_ID = 0x0A, OP_XMOS = 0x04;
export const xmosParamRead = (tile: number, slot: number): Command => ({op:OP_XMOS,target:XMOS_ID,cmd:0x02,payload:new Uint8Array([tile,slot]),read:true});
export const xmosEnableRead = (tile: number, slot: number): Command => ({op:OP_XMOS,target:XMOS_ID,cmd:0x06,payload:new Uint8Array([tile,slot]),read:true});
export function parseXmosParamRead(tile: number, slot: number, row: number[]) {
  if (row.length < 3 || row[0] !== tile || row[1] !== slot || row.length > 3 + PARAM_BYTES) return null;
  return {algo:row[2] ?? 0, values:padParams(row.slice(3))};
}
export function parseXmosEnable(tile: number, slot: number, row: number[]): boolean | null {
  return row.length === 3 && row[0] === tile && row[1] === slot ? row[2] !== 0 : null;
}
/** Parse a 0x23 / 0x71 response into algo + 20 bytes. */
export function parseSlotRead(tile: 0|1, slot: number, row: number[]) {
  const h = head(tile, slot);
  // Firmware trims trailing param bytes (real reply: 00 14 52 18 80 00 FF 04 00 60 80), so Tile 0 is slot + u8 algo + 0..20 bytes.
  if (tile === 0 && row.length >= 2 && row.length <= h.length + 1 + PARAM_BYTES && row[0] === slot) return {algo:row[1] ?? 0, values:padParams(row.slice(2))};
  if (row.length !== h.length + 4 + PARAM_BYTES || h.some((v,i)=>row[i]!==v)) throw new Error(`Tile ${tile} Slot ${slot} 回读格式错误`);
  const b = row.slice(h.length);
  return {algo:(b[0]??0) | ((b[1]??0)<<8) | ((b[2]??0)<<16) | ((b[3]??0)*16777216), values:b.slice(4)};
}

/** Lenient variant for device readback: null when the MCU has no slot data yet (e.g. replies a bare 00). */
export function tryParseSlotRead(tile: 0|1, slot: number, row: number[]) {
  try { return parseSlotRead(tile, slot, row); } catch { return null; }
}
export const MUSIC_MODE_GET: Command = {cmd:0x9D,payload:new Uint8Array([]),read:true};
/** CMD_MUSIC_MODE_SET 0x9C: 0=free (manual), 1=intermediate (semi-auto), 2=beginner (auto). FX slots only accept writes in free mode. */
export const MUSIC_MODE_NAMES = ['自由','进阶','新手'] as const;
export const MANUAL_MODE = 0;
export const musicModeSet = (mode: number): Command => {
  if (!Number.isInteger(mode) || mode < 0 || mode > 2) throw new Error('音乐模式非法');
  return {cmd:0x9C,payload:new Uint8Array([mode])};
};
export const ACK_TEXT: Record<number,string> = {0:'OK',1:'校验和错误 ERR_CHECKSUM',2:'未知命令 ERR_UNKNOWN_CMD',3:'参数错误 ERR_INVALID_PARAM',4:'设备超时 ERR_TIMEOUT',5:'设备忙 ERR_DEVICE_BUSY',6:'内存错误 ERR_MEMORY',7:'硬件错误 ERR_HARDWARE',8:'权限错误 ERR_PERMISSION',9:'未就绪 ERR_NOT_READY',10:'溢出 ERR_OVERFLOW',11:'下溢 ERR_UNDERFLOW',12:'未找到 ERR_NOT_FOUND',13:'连接错误 ERR_CONNECTION',14:'协议错误 ERR_PROTOCOL',15:'不支持 ERR_UNSUPPORTED'};
export function ackMessage(payload: Uint8Array): string {
  const code = payload.length === 1 ? (payload[0] ?? 0) & 0x7f : undefined;
  const hexText = Array.from(payload).map(b=>b.toString(16).toUpperCase().padStart(2,'0')).join(' ');
  const text = code === undefined ? undefined : ACK_TEXT[code];
  return `设备拒绝指令 ACK=${hexText}` + (text ? `（${text}）` : '');
}

type Slot = {select:number; enabled:boolean; algo:number; values:number[]};
/**
 * Mirrors the legacy select/enable/clean/params descriptors. Only slots whose
 * effective xmos_slot_data_t changed are written, then one refresh per tile.
 */
export class SlotMirror {
  tiles: Slot[][] = SLOT_COUNT.map(n => Array.from({length:n}, () => ({select:0,enabled:false,algo:0,values:[]})));
  private sent: string[][] = SLOT_COUNT.map(n => Array<string>(n).fill(''));
  private dirty = new Set<string>();
  private tone: string | null = null;
  /** Returns a command to send now (gain), null when only the mirror changed. */
  apply(text: string): Command | null {
    const [name,...args] = text.trim().split(/\s+/);
    if (name === 'cmd_xmos_set_gain_ctrl') {
      const id = GAIN_IDS[args[0] ?? '']; const v = Number(args[1]);
      if (id === undefined || !Number.isInteger(v) || v < 0 || v > 127) throw new Error('Gain参数错误');
      return {cmd:CMD.GAIN_SET,payload:new Uint8Array([0,id,v])};
    }
    if (name === 'cmd_set_tone') { this.tone = args[0] || DEFAULT_TONE; return null; }
    if (name === 'cmd_xmos_set_mute_ctrl') throw new Error('0x03协议暂无Mute指令，未发送');
    const v = args.map(Number); const tile = v[0];
    if (tile !== 0 && tile !== 1) throw new Error('Tile非法');
    const slots = this.tiles[tile];
    if (!slots) throw new Error('Tile非法');
    const at = (s: number | undefined) => { const r = s === undefined ? undefined : slots[s]; if (!r) throw new Error('槽位非法'); this.dirty.add(`${tile}:${s}`); return r; };
    switch (name) {
      case 'cmd_xmos_set_slot_algo_select': slots.forEach((r,s)=>{ const id=v[s+1]??0; if(r.select!==id){r.select=id;this.dirty.add(`${tile}:${s}`);} }); break;
      case 'cmd_xmos_set_slot_enable': at(v[1]).enabled = v[2] === 1; break;
      case 'cmd_xmos_set_slot_clean': { const r = at(v[1]); r.algo = 0; r.values = []; break; }
      case 'cmd_xmos_set_algo_params': { const r = at(v[1]); r.algo = v[2] ?? 0; r.values = u8(v.slice(3)); if (r.values.length > PARAM_BYTES) throw new Error('参数超过20字节'); break; }
      default: throw new Error('不支持的指令: ' + name);
    }
    return null;
  }
  hasPending() { return this.dirty.size > 0 || this.tone !== null; }
  /** Whole-slot writes for changed slots, followed by one refresh per touched tile. */
  flush(fullTile0 = false): Command[] {
    if (fullTile0) for (let slot = 0; slot < 5; slot++) this.dirty.add(`0:${slot}`);
    const out: Command[] = []; const touched = new Set<0|1>(); 
    for (const key of [...this.dirty].sort()) {
      const [t,s] = key.split(':').map(Number) as [0|1,number];
      const r = this.tiles[t]?.[s];
      const sent = this.sent[t];
      if (!r || !sent) throw new Error('槽位非法');
      const algo = r.enabled && r.select ? r.select : 0;
      const values = algo && r.algo === algo ? r.values : [];
      const c = slotWrite(t, s, algo, values); const sig = Array.from(c.payload).join(',');
      if (!(fullTile0 && t === 0) && sent[s] === sig) continue;
      sent[s] = sig; out.push(c); touched.add(t);
    }
    this.dirty.clear();
    // Preset loads: SET TONE goes first inside the same Tile 0 transaction, as in the firmware reference log.
    if (this.tone !== null) { out.unshift(setTone(this.tone)); this.tone = null; }
    const seen = new Set<string>();
    // 0x22 is guard-auto-refreshed by firmware; no extra 0x24 for Tile 0.
    if (touched.has(1)) { const r = refresh(1); const k = r.cmd+':'+Array.from(r.payload).join(','); if (!seen.has(k)) { seen.add(k); out.push(r); } }
    return out;
  }
  /** Record device state read back so later writes diff against it. */
  setFromDevice(tile: 0|1, slot: number, algo: number, values: number[], enabled = algo !== 0) {
    const r = this.tiles[tile]?.[slot]; const sent = this.sent[tile];
    if (!r || !sent) throw new Error('槽位非法');
    r.select = algo; r.enabled = enabled; r.algo = algo; r.values = values;
    sent[slot] = Array.from(slotWrite(tile, slot, algo, values).payload).join(',');
  }
  /** Current Tile 0 slots as whole-slot writes (disabled slots as algo 0), for STORE. */
  tile0Writes(): Command[] {
    return (this.tiles[0] ?? []).map((r, s) => { const algo = r.enabled && r.select ? r.select : 0; return slotWrite(0, s, algo, algo && r.algo === algo ? r.values : []); });
  }
  /** Forget what was sent (e.g. new connection) so the next flush rewrites everything. */
  reset() { this.sent = SLOT_COUNT.map(n => Array<string>(n).fill('')); }
}

/** 0xEE TIMBRE_GET_PRESET_NAME (inst 0): [inst, name bytes…]; zero padding trimmed. null when only an ACK came back. */
export function parsePresetName(row: number[]): string | null {
  if (row.length < 2 || row[0] !== 0) return null;
  const end = row.indexOf(0, 1);
  const bytes = Uint8Array.from(row.slice(1, end < 0 ? undefined : end));
  if (!bytes.length) return null;
  try { return new TextDecoder('utf-8', {fatal:true}).decode(bytes).trim() || null; } catch { return null; }
}
