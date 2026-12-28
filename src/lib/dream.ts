// Page side of the Dream sound bank update. The desktop host (native/Source/DreamHost.cpp) reads the file and
// talks USB; the page only asks, shows and polls, so nothing here builds protocol bytes.
import { nativeCall } from './nativeSerial';

export interface DreamBank { name: string; size: number; startWord: number; endWord: number }
export interface DreamRange { name: string; start: number; end: number }
export interface DreamDevice { ranges: DreamRange[] }
export interface DreamStatus { state: 'idle' | 'running' | 'done' | 'failed'; sent: number; total: number; wrote: boolean; code: string; detail: string }

export class DreamError extends Error {
  constructor(readonly code: string, readonly detail = '') { super(dreamMessage(code)); }
}

const MESSAGES: Record<string, string> = {
  bad_magic: '不是 Dream 音色库文件（缺少 Bank 文件头）',
  bad_section: '音色库缺少 5000IS 标识，已拒绝写入',
  bad_size: '文件头里的地址范围与文件大小不一致，文件可能不完整',
  no_file: '请先选择音色库文件',
  file_changed: '选择之后文件内容变了，请重新选择',
  read_failed: '读取音色库文件失败',
  not_found: '没有找到琴的 USB 设备，请确认琴已开机并用 USB 连接',
  no_interface: '找到了琴，但没有找到音源烧录接口',
  open_failed: '音源烧录接口打不开，请关闭原厂烧录工具后重试',
  unsupported: '当前系统不支持音源升级',
  busy: '正在写入音色库，请稍候',
  usb_write: 'USB 发送失败',
  usb_read: '琴没有按时回应',
  bad_reply: '琴返回了无法识别的数据',
  device_status: '琴拒绝了写入指令',
  bad_ranges: '琴返回的分区信息无法识别',
  no_range: '文件起始地址与琴内任何分区起点都不一致，已禁止写入',
};
export const dreamMessage = (code: string) => MESSAGES[code] ?? '音色库写入未完成';

/** Header addresses count 16-bit words. */
export const wordsToMB = (words: number) => (words * 2 / 1048576).toFixed(2);
export const hexWord = (word: number) => `0x${word.toString(16).toUpperCase().padStart(8, '0')}`;

type Raw = Record<string, unknown> | null | undefined;
function checked(result: unknown): Record<string, unknown> | null {
  const o = result as Raw;
  if (!o) return null;
  if (typeof o['error'] === 'string') throw new DreamError(o['error'], typeof o['detail'] === 'string' ? o['detail'] : '');
  return o;
}
const number = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);

/** Null when the file dialog was cancelled. */
export async function chooseBank(): Promise<DreamBank | null> {
  const o = checked(await nativeCall('dreamChoose'));
  return o ? { name: String(o['name'] ?? ''), size: number(o['size']), startWord: number(o['startWord']), endWord: number(o['endWord']) } : null;
}

/** Read only. */
export async function probeDevice(): Promise<DreamDevice> {
  const o = checked(await nativeCall('dreamProbe'));
  const ranges = Array.isArray(o?.['ranges']) ? (o['ranges'] as Record<string, unknown>[]).map(r => ({ name: String(r['name'] ?? ''), start: number(r['start']), end: number(r['end']) })) : [];
  return { ranges };
}

/** Same rule as dream::matchRange, which the host applies again before writing: the file must start exactly at an area start and fit in it. */
export const matchRange = (device: DreamDevice, bank: DreamBank): DreamRange | undefined =>
  device.ranges.find(r => r.start === bank.startWord && bank.endWord <= r.end);

export async function startWrite(): Promise<void> {
  const result = await nativeCall('dreamStart');
  if (result !== true) { checked(result); throw new DreamError('unknown'); }
}

export async function readStatus(): Promise<DreamStatus> {
  const o = (await nativeCall('dreamStatus')) as Raw;
  const state = o?.['state'];
  return {
    state: state === 'running' || state === 'done' || state === 'failed' ? state : 'idle',
    sent: number(o?.['sent']), total: number(o?.['total']), wrote: o?.['wrote'] === true,
    code: String(o?.['code'] ?? ''), detail: String(o?.['detail'] ?? ''),
  };
}
