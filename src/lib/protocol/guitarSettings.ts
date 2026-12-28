import { RIGHT_HAND_GET, parseRightHand, type Ag2Params } from '../ag2Curve';
import { MUSIC_MODE_NAMES, type Command } from './xmos';

/** Simulator consumes the single-byte mode itself, including the valid zero/manual value. */
export function parseMusicMode(data: ArrayLike<number>): number | null {
  const value = data[0];
  return data.length === 1 && value !== undefined && value >= 0 && value < MUSIC_MODE_NAMES.length ? value : null;
}

/** Diagnostic interpretation only: manual GET does not change editor state. */
export function describeGetValue(command: Command, data: Uint8Array): string | null {
  const op = command.op ?? 3;
  if ((op === 3 && command.cmd === 0x91) || (op === 0x11 && command.cmd === 0x12)) {
    const low = data[0];
    if (low === undefined || (data.length !== 1 && data.length !== 2)) return null;
    const bpm = low + (data.length === 2 ? (data[1] ?? 0) * 256 : 0);
    return bpm >= 40 && bpm <= 300 ? `BPM=${bpm}（${data.length === 1 ? '模拟器单字节' : '小端双字节'}）` : 'BPM 返回值不在 40~300 内，暂不判定为有效速度';
  }
  if (op === 3 && command.cmd === 0x9D) {
    const mode = parseMusicMode(data);
    return mode === null ? null : `音乐模式=${mode}（${MUSIC_MODE_NAMES[mode]}；按模拟器单字节格式解读）`;
  }
  if (op === 3 && (command.cmd === 0x97 || command.cmd === 0x9A) && data.length === 1) {
    return `${command.cmd === 0x97 ? '左手' : '右手'}模式值=${data[0]}（按模拟器单字节格式解读）`;
  }
  return null;
}

export type GuitarZone = { mode: number; sound: number; midiOn: boolean; trigger: number; note: number };
export type GuitarMidi = { mpe: boolean; channel: number; local: boolean; bend: 12 | 24; clock: number; clockOn: boolean };
export type GuitarSettings = { curve?: Ag2Params; resource?: { kind: 'drum' | 'style'; slot: number; cfgId: number; nameZh: string; nameEn: string }; drumType?: number; zones: Partial<GuitarZone>[]; midi: Partial<GuitarMidi>; velMax?: number; sensitivity?: number; muteEnabled?: boolean; bpm?: number; capo?: number; musicMode?: number; drum?: boolean; toneSlot?: number; toneNameZh?: string; toneNameEn?: string; toneCfgId?: string; chordMode?: number; dual?: boolean; leftMode?: number; rightMode?: number };
type Query = { command: Command; max: number; zone?: number; key: 'mode' | 'sound' | 'velMax' | 'local' | 'channel' | 'sensitivity' | 'muteEnabled' | 'bpm' | 'capo' | 'musicMode' | 'drum' | 'dual' | 'leftMode' | 'rightMode' };
/** Supported MUSIC reads only; MUSIC_EXT settings are deferred, resource writes are unchanged. */
export function guitarSettingsQueries(): Query[] {
  const queries: Query[] = [];
  for (const [op, cmd, key, max] of [
    [3, 0x91, 'bpm', 300], [3, 0x94, 'capo', 12], [3, 0x9D, 'musicMode', 2],
    [3, 0x97, 'leftMode', 1], [3, 0x9A, 'rightMode', 1],
    [3, 0xD9, 'sensitivity', 2], [3, 0xDC, 'muteEnabled', 1],
    [3, 0x11, 'drum', 1], [3, 0xB1, 'dual', 1],
  ] as const) queries.push({command:{op,cmd,payload:new Uint8Array(key==='drum' || key==='dual' ? [0] : []),read:true,flags:0x40},key,max});
  for (const zone of [0, 1, 2]) {
    for (const [cmd,key,max] of [[0xAA,'mode',4],[0xAC,'sound',9]] as const)
      queries.push({command:{op:3,cmd,payload:new Uint8Array([0,zone]),read:true,flags:0x40},zone,key,max});
  }
  for (const [cmd,key,max] of [[0xAE,'velMax',127],[0xC9,'local',1],[0xDF,'channel',16]] as const)
    queries.push({command:{op:3,cmd,payload:new Uint8Array([0]),read:true,flags:0x40},key,max});
  return queries;
}
export function parseBpm(data: ArrayLike<number>): number | null {
  const low=data[0];
  if(low===undefined || (data.length!==1 && data.length!==2)) return null;
  const value=low+(data.length===2 ? (data[1] ?? 0)*256 : 0);
  return value>=40 && value<=300 ? value : null;
}
/** Native sensitivity is not proof of the right-hand control points; never synthesize curves from it. */
export function decodeGuitarSetting(settings: GuitarSettings, query: Query, data: Uint8Array): boolean {
  const {key,zone,max,command}=query;
  if (zone!==undefined) {
    if(data.length!==3 || data[0]!==0 || data[1]!==zone) return false;
    const value=data[2], dest=settings.zones[zone];
    if(value===undefined || value>max || !dest) return false;
    if(key==='mode' || key==='sound') dest[key]=value;
    return true;
  }
  if(command.payload.length===1) {
    if(data.length!==2 || data[0]!==0) return false;
    const value=data[1]; if(value===undefined || value>max) return false;
    if(key==='drum' || key==='dual') settings[key]=value===1;
    if(key==='velMax') settings.velMax=value;
    if(key==='local') settings.midi.local=value===1;
    if(key==='channel') settings.midi.channel=value;
    return true;
  }
  if(key==='bpm') {const bpm=parseBpm(data); if(bpm===null) return false; settings.bpm=bpm;return true;}
  const raw=data[0]; if(data.length!==1 || raw===undefined) return false;
  const value=key==='capo' && raw>=128 ? raw-256 : raw;
  if(value>max || value<(key==='capo' ? -12 : 0)) return false;
  if(key==='muteEnabled' || key==='drum' || key==='dual') settings[key]=value===1;
  else if(key==='capo' || key==='musicMode' || key==='sensitivity' || key==='leftMode' || key==='rightMode') settings[key]=value;
  return true;
}
export async function readGuitarSettings(
  request:(command:Command)=>Promise<Uint8Array>, report:(message:string)=>void,
  active:()=>boolean=()=>true, onProgress?:(done:number)=>void,
):Promise<GuitarSettings> {
  const settings:GuitarSettings={zones:[{},{},{}],midi:{}};
  const queries=guitarSettingsQueries();
  for(const [index,query] of queries.entries()) {
    if(!active()) break;
    const label=`主页 OP03 CMD${query.command.cmd.toString(16)}${query.zone===undefined?'':` 区域${query.zone+1}`}`;
    try {
      const data=await request(query.command);
      if(!active()) break;
      if(!decodeGuitarSetting(settings,query,data)) report(`${label}: 返回格式不匹配，保留该项当前值`);
    } catch(error) {if(!active()) break;report(`${label}: 读取失败，继续同步其余项 (${String(error)})`);}
    onProgress?.((index+1)/queries.length);
  }
  if (active()) {
    try {
      const curve = parseRightHand(await request(RIGHT_HAND_GET));
      if (active()) { if (curve) settings.curve = curve; else report('右手参数: 返回格式不匹配，保留当前值'); }
    } catch (error) { if (active()) report(`右手参数读取失败: ${String(error)}`); }
  }
  return settings;
}

/** 0x21 TIMBRE_GET_TONE reply is ch + 5-byte ASCII tone id; anything else (bare ACK) is no value. */
export function parseToneRead(data: ArrayLike<number>): string | null {
  if (data.length !== 6 || data[0] !== 0) return null;
  const chars = Array.from(data).slice(1);
  return chars.every(c => c >= 0x20 && c < 0x7f) ? String.fromCharCode(...chars) : null;
}