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
export type GuitarSettings = { zones: Partial<GuitarZone>[]; midi: Partial<GuitarMidi>; velMax?: number };

type Query = { command: Command; max: number; zone?: number; key: keyof GuitarZone | keyof GuitarMidi | 'velMax' };
/** GET frames use flags 0x40 (request needing a reply); 0x00 is a notification the firmware never answers. Replies echo inst_id and (for zone reads) zone before the value. */
export function guitarSettingsQueries(): Query[] {
  const queries: Query[] = [];
  for (const zone of [0, 1, 2]) {
    for (const [op, cmd, key, max] of [
      [3, 0xAA, 'mode', 4], [3, 0xAC, 'sound', 9],
      [0x12, 0x41, 'midiOn', 1], [0x12, 0x43, 'trigger', 1], [0x12, 0x45, 'note', 127],
    ] as const) queries.push({ command: { op, cmd, payload: new Uint8Array([0, zone]), read: true, flags: 0x40 }, zone, key, max });
  }
  for (const [op, cmd, key, max] of [
    [3, 0xAE, 'velMax', 127], [3, 0xC9, 'local', 1], [3, 0xDF, 'channel', 16],
    [0x12, 0x33, 'mpe', 1], [0x12, 0x35, 'bend', 1], [0x12, 0x39, 'clock', 3],
  ] as const) queries.push({ command: { op, cmd, payload: new Uint8Array([0]), read: true, flags: 0x40 }, key, max });
  return queries;
}

export async function readGuitarSettings(
  request: (command: Command) => Promise<Uint8Array>,
  report: (message: string) => void,
  active: () => boolean = () => true,
  onProgress?: (done: number) => void,
): Promise<GuitarSettings> {
  const settings: GuitarSettings = { zones: [{}, {}, {}], midi: {} };
  let silent = 0;
  const queries = guitarSettingsQueries();
  for (const [index, query] of queries.entries()) {
    onProgress?.(index / queries.length);
    if (!active()) break;
    if (silent >= 3) { report('设备连续未应答查询，停止回读，界面保持当前配置'); break; }
    const label = `主页 OP${query.command.op?.toString(16)} CMD${query.command.cmd.toString(16)}${query.zone === undefined ? '' : ` 区域${query.zone + 1}`}`;
    try {
      const data = await request(query.command);
      silent = 0;
      if (!active()) break;
      // Bare 00 = firmware has no value for this item: keep the UI silently.
      if (data.length === 1 && data[0] === 0) continue;
      const expected = query.zone === undefined ? 2 : 3;
      const value = data[expected - 1];
      if (data.length !== expected || data[0] !== 0 || (query.zone !== undefined && data[1] !== query.zone) || value === undefined || value > query.max) {
        report(`${label}: 返回数据无效，未同步该项`); continue;
      }
      if (query.zone !== undefined) {
        const zone = settings.zones[query.zone];
        if (!zone) continue;
        if (query.key === 'midiOn') zone.midiOn = value === 0;
        else if (query.key === 'mode' || query.key === 'sound' || query.key === 'trigger' || query.key === 'note') zone[query.key] = value;
      } else {
        if (query.key === 'velMax') settings.velMax = value;
        else if (query.key === 'local') settings.midi.local = value === 1;
        else if (query.key === 'mpe') settings.midi.mpe = value === 0;
        else if (query.key === 'bend') settings.midi.bend = value === 0 ? 12 : 24;
        else if (query.key === 'channel') settings.midi.channel = value;
        else if (query.key === 'clock') { settings.midi.clockOn = value !== 0; if (value !== 0) settings.midi.clock = value; }
      }
    } catch (error) { silent++; report(`${label}: 读取失败，未同步该项 (${String(error)})`); }
  }
  onProgress?.(1);
  return settings;
}

/** 0x21 TIMBRE_GET_TONE reply is ch + 5-byte ASCII tone id; anything else (bare ACK) is no value. */
export function parseToneRead(data: ArrayLike<number>): string | null {
  if (data.length !== 6 || data[0] !== 0) return null;
  const chars = Array.from(data).slice(1);
  return chars.every(c => c >= 0x20 && c < 0x7f) ? String.fromCharCode(...chars) : null;
}