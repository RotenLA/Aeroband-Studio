import { describe, expect, it } from 'bun:test';
import data from '@/data/drumDiscs.json';
import { createChordPages, cellsPerBar, visibleDiscs } from '@/lib/chordTrack';
import { DrumEngine } from '@/lib/drumEngine';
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

for (const section of ['verse', 'chorus', 'bridge'] as const) {
  it(`${section} loops at its selected four/eight-bar length without erasing hidden bars`, () => {
    const engine = new DrumEngine();
    const pages = createChordPages();
    const first = { letter: 5, acc: 0, attr: 1 };
    const fifth = { letter: 1, acc: 0, attr: 6 };
    pages[section].bars[0] = [first, null, null, null];
    pages[section].bars[4] = [fifth, null, null, null];
    pages[section].length = 4;
    engine.setChordPages(pages, [4, 4]);
    expect(engine['chordAt'](16, section)).toEqual(first);
    pages[section].length = 8;
    engine.setChordPages(pages, [4, 4]);
    expect(engine['chordAt'](16, section)).toEqual(fifth);
    expect(engine['chordAt'](32, section)).toEqual(first);
    const other = section === 'verse' ? 'chorus' : 'verse';
    expect(pages[other].length).toBe(8);
  });
}
