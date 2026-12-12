import { describe, expect, it } from 'bun:test';
import data from '@/data/drumDiscs.json';
import { cellsPerBar, visibleDiscs } from '@/lib/chordTrack';
describe('chord track metre', () => {
  it('bar cells follow the metre, never more than four', () => {
    expect([cellsPerBar([4, 4]), cellsPerBar([3, 4]), cellsPerBar([2, 4]), cellsPerBar([6, 8])]).toEqual([4, 3, 2, 2]);
  });
  it('bass off shows every disc; bass on keeps only the chosen metre', () => {
    const discs = [{ ts: [4, 4] }, { ts: [3, 4] }, { ts: [4, 4] }];
    expect(visibleDiscs(discs, false, [3, 4])).toEqual([0, 1, 2]);
    expect(visibleDiscs(discs, true, [4, 4])).toEqual([0, 2]);
  });
  it('the library has no 12/8 discs', () => {
    expect(data.styles.flatMap(s => s.discs).some(d => d.ts[0] === 12)).toBe(false);
  });
});
