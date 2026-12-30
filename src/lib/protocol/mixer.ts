// Guitar mixer (OP 0x03, 0x63~0x68) from AG02通讯协议_6.xlsx. SET only fills the cache; 0x68 applies it.
import type { Command } from './xmos';

/** Parts the app drives on the guitar. Mic is not offered. */
export const MIXER_PARTS = ['performance', 'part2', 'bass', 'drums'] as const;
export type MixerPart = typeof MIXER_PARTS[number];
/** mixer_kid_t: every part has a VALUE kid (1~7) and a MUTE kid (8~14). */
export const MIXER_KID: Record<MixerPart, { value: number; mute: number }> = {
  performance: { value: 1, mute: 8 },
  drums: { value: 4, mute: 11 },
  bass: { value: 5, mute: 12 },
  part2: { value: 6, mute: 13 },
};
export type MixerState = Partial<Record<MixerPart, { value?: number; muted?: boolean }>>;
export const MIXER_MAX = 100;

/** Beginner (music mode 2) plays two parts; free and intermediate only have the performance part. Bass and drums always show. */
export const mixerPartsFor = (musicMode: number | null): MixerPart[] => musicMode === 2 ? ['performance', 'part2', 'bass', 'drums'] : ['performance', 'bass', 'drums'];

export function mixerSetValue(part: MixerPart, value: number): Command {
  if (!Number.isInteger(value) || value < 0 || value > MIXER_MAX) throw new Error(`声部音量超出范围 0~${MIXER_MAX}`);
  return { cmd: 0x63, payload: new Uint8Array([0, MIXER_KID[part].value, value]) };
}
export const mixerSetMute = (part: MixerPart, muted: boolean): Command => ({ cmd: 0x65, payload: new Uint8Array([0, MIXER_KID[part].mute, muted ? 1 : 0]) });
/** The workbook lists refresh kids as 0=ALL, 1~12; a kid above 12 is refreshed through ALL. */
export const mixerRefresh = (kid: number): Command => ({ cmd: 0x68, payload: new Uint8Array([0, kid >= 1 && kid <= 12 ? kid : 0]) });
export const mixerValueWrite = (part: MixerPart, value: number): Command[] => [mixerSetValue(part, value), mixerRefresh(MIXER_KID[part].value)];
export const mixerMuteWrite = (part: MixerPart, muted: boolean): Command[] => [mixerSetMute(part, muted), mixerRefresh(MIXER_KID[part].mute)];

export const mixerGetValue = (part: MixerPart): Command => ({ cmd: 0x64, payload: new Uint8Array([0, MIXER_KID[part].value]), read: true, flags: 0x40 });
export const mixerGetMute = (part: MixerPart): Command => ({ cmd: 0x66, payload: new Uint8Array([0, MIXER_KID[part].mute]), read: true, flags: 0x40 });
/** Replies echo inst_id and kid; anything else (a bare ACK, another kid) is no value. */
export function parseMixerValue(part: MixerPart, data: ArrayLike<number>): number | null {
  const value = data[2];
  return data.length === 3 && data[0] === 0 && data[1] === MIXER_KID[part].value && value !== undefined && value <= MIXER_MAX ? value : null;
}
export function parseMixerMute(part: MixerPart, data: ArrayLike<number>): boolean | null {
  const value = data[2];
  return data.length === 3 && data[0] === 0 && data[1] === MIXER_KID[part].mute && (value === 0 || value === 1) ? value === 1 : null;
}
