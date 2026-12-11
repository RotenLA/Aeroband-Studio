import catalog from './getCatalog.json';
import type { Command } from './xmos';
export const GET_CATALOG = catalog;
export type GetItem = (typeof GET_CATALOG)[number];
export function buildDebugGet(item: GetItem, payload: string, flags: number): Command {
  if (flags !== 0 && flags !== 64) throw new Error('Flags 只能为 00 或 40');
  const clean = payload.trim();
  if (clean && !/^[\da-fA-F]{2}(?:\s+[\da-fA-F]{2})*$/.test(clean)) throw new Error('请求参数须为两位十六进制字节，以空格分隔');
  return { op: item.op, cmd: item.cmd, flags, read: true, payload: new Uint8Array(clean ? clean.split(/\s+/).map(b => parseInt(b,16)) : []) };
}
