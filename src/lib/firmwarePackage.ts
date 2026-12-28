/** Parser for the guitar's whole-unit firmware package (`PKGF`): checked locally before anything is sent. */

export type FirmwarePart = { name: string; device: number; size: number };
export type FirmwarePackage = { data: Uint8Array; crc: number; parts: FirmwarePart[] };

export class PackageError extends Error {}

const CRC_TABLE = Uint32Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let i = 0; i < 8; i++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

/** Standard CRC-32 (zlib); the firmware checks the whole file with it in OTA_EOT. */
export function crc32(data: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < data.length; i++) c = (CRC_TABLE[(c ^ (data[i] ?? 0)) & 0xff] ?? 0) ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** Header: magic, u16 version, u16 count, u32 table bytes, u32 file size, u32 (unused here). */
const HEADER = 20;
/** Entry: 32-byte name, u32 device id, u32 offset, u32 size, u32 CRC-32. */
const ENTRY = 48;

export function parseFirmwarePackage(data: Uint8Array): FirmwarePackage {
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  if (data.length < HEADER || String.fromCharCode(...data.subarray(0, 4)) !== 'PKGF')
    throw new PackageError('不是琴的固件包（缺少 PKGF 文件头）');
  if (view.getUint16(4, true) !== 1) throw new PackageError('不支持的固件包版本');
  const count = view.getUint16(6, true);
  const table = view.getUint32(8, true);
  if (count < 1 || count > 64 || table !== count * ENTRY || HEADER + table > data.length)
    throw new PackageError('固件包索引损坏');
  if (view.getUint32(12, true) !== data.length) throw new PackageError('固件包长度与文件头不一致，文件可能不完整');

  const parts: FirmwarePart[] = [];
  for (let i = 0; i < count; i++) {
    const at = HEADER + i * ENTRY;
    const nameBytes = data.subarray(at, at + 32);
    const end = nameBytes.indexOf(0);
    const name = new TextDecoder().decode(end < 0 ? nameBytes : nameBytes.subarray(0, end));
    const device = view.getUint32(at + 32, true);
    const offset = view.getUint32(at + 36, true);
    const size = view.getUint32(at + 40, true);
    if (offset < HEADER + table || offset + size > data.length) throw new PackageError('固件包索引损坏');
    if (crc32(data.subarray(offset, offset + size)) !== view.getUint32(at + 44, true))
      throw new PackageError('固件包校验失败，文件可能已损坏');
    parts.push({ name, device, size });
  }
  return { data, crc: crc32(data), parts };
}
