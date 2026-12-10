// Guitar-side settings from AG02通讯协议_4.xlsx. inst_id is always 0.
import { OP_MUSIC_EXT, type Command } from './xmos';

const u8 = (v: number, max: number, what: string) => {
  if (!Number.isInteger(v) || v < 0 || v > max) throw new Error(`${what}超出范围 0~${max}`);
  return v;
};
const zoneCheck = (zone: number) => u8(zone, 2, '敲击区');

/** Tap plate (OP 0x03): writes only fill the cache; tapRefresh (0xAF) applies them. */
export const TAP_MODES = ['无', '演奏', '鼓机开关', '旋律开关', '泛音开关'] as const;
// Display order differs from firmware IDs: melody=3, drum=2.
export const TAP_MODE_ORDER = [0, 1, 3, 2, 4] as const;
export const PLATE_SOUNDS = ['打板 1', '拍弦', '底鼓', '军鼓', '闭镲', '音效 1', '音效 2', '音效 3', '音效 4', '音效 5'] as const;
export const tapZoneMode = (zone: number, mode: number): Command => ({ cmd: 0xA9, payload: new Uint8Array([0, zoneCheck(zone), u8(mode, 4, '分区模式')]) });
export const tapZoneSound = (zone: number, sound: number): Command => ({ cmd: 0xAB, payload: new Uint8Array([0, zoneCheck(zone), u8(sound, 9, '音效')]) });
export const tapVelocityMax = (v: number): Command => ({ cmd: 0xAD, payload: new Uint8Array([0, u8(v, 127, '力度上限')]) });
export const tapRefresh: Command = { cmd: 0xAF, payload: new Uint8Array([0]) };

/** Tap zone MIDI Out (OP 0x12). Firmware enable byte is inverted: 0 = on, 1 = off. */
export const TAP_TRIGGERS = ['Gate', 'Trigger', 'Toggle'] as const;
export const tapMidiEnable = (zone: number, on: boolean): Command => ({ op: OP_MUSIC_EXT, cmd: 0x40, payload: new Uint8Array([0, zoneCheck(zone), on ? 0 : 1]) });
export const tapMidiTrigger = (zone: number, t: number): Command => ({ op: OP_MUSIC_EXT, cmd: 0x42, payload: new Uint8Array([0, zoneCheck(zone), u8(t, 2, '触发方式')]) });
export const tapMidiNote = (zone: number, note: number): Command => ({ op: OP_MUSIC_EXT, cmd: 0x44, payload: new Uint8Array([0, zoneCheck(zone), u8(note, 127, '音符')]) });

/** MIDI output: 0 = per-string channels, 1~16 = fixed channel. */
export const midiOutputChannel = (ch: number): Command => ({ cmd: 0xDE, payload: new Uint8Array([0, u8(ch, 16, 'MIDI 通道')]) });
export const midiLocalControl = (on: boolean): Command => ({ cmd: 0xC8, payload: new Uint8Array([0, on ? 1 : 0]) });
/** MPE mode byte is inverted: 0 = on, 1 = off. Pitch bend range: 0 = 12, 1 = 24 semitones. */
export const mpeMode = (on: boolean): Command => ({ op: OP_MUSIC_EXT, cmd: 0x32, payload: new Uint8Array([0, on ? 0 : 1]) });
export const pitchBendRange = (semis: 12 | 24): Command => ({ op: OP_MUSIC_EXT, cmd: 0x34, payload: new Uint8Array([0, semis === 24 ? 1 : 0]) });
export const vibCc = (cc: number): Command => ({ op: OP_MUSIC_EXT, cmd: 0x36, payload: new Uint8Array([0, u8(cc, 127, 'Vib CC')]) });
export const CLOCK_MODES = ['关闭', '本地输出', '外部 USB', '外部蓝牙'] as const;
export const midiClockMode = (mode: number): Command => ({ op: OP_MUSIC_EXT, cmd: 0x38, payload: new Uint8Array([0, u8(mode, 3, 'Clock 模式')]) });
