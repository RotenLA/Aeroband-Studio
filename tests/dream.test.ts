import { describe, expect, it } from 'bun:test';
import { matchRange, type DreamBank } from '../src/lib/dream';

// Areas and file header as read from the instrument and AG02_SoundBank_v1.2.3.bin.
const device = { ranges: [{ name: 'Firmware', start: 0x40000, end: 0x80000 }, { name: 'Soundbank', start: 0x80000, end: 0x40000000 }] };
const bank = (startWord: number, endWord: number): DreamBank => ({ name: 'a.bin', size: (endWord - startWord) * 2, startWord, endWord });

describe('dream sound bank target', () => {
  it('writes only from the start of an area that holds the whole file', () => {
    expect(matchRange(device, bank(0x80000, 0x3719e800))?.name).toBe('Soundbank');
    expect(matchRange(device, bank(0x80800, 0x3719e800))).toBeUndefined();
    expect(matchRange(device, bank(0x80000, 0x40000800))).toBeUndefined();
  });
});
