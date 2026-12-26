import { describe, expect, test } from 'bun:test';
import {
  BASS_LANE, BASS_TONES, DRUM_TONES, FRET_LANES, HARDWARE_SLOTS, PART2_TONES, clearSteps, copySteps, createDraft, draftSteps, fitDraft, hasBassResend, hitCount,
  kindForMode, part1Tones, pasteSteps, sectionBars, stepsPerBar, toggleStep, tracksFor,
} from '../src/lib/creation';
import { seedToneLibrary } from '../src/lib/presetPolicy';

describe('creation window model', () => {
  test('free and intermediate edit one drum-machine track, beginner a three-track style pack', () => {
    expect(tracksFor(kindForMode(0))).toEqual(['rhythm']);
    expect(tracksFor(kindForMode(1))).toEqual(['rhythm']);
    expect(tracksFor(kindForMode(2))).toEqual(['part1', 'part2', 'rhythm']);
  });
  test('only the standalone drum machine offers the bass-tone resend switch', () => {
    expect(hasBassResend('drum')).toBe(true);
    expect(hasBassResend('style')).toBe(false);
  });
  test('grid follows the metre: 16 steps in 4/4, 12 in 3/4 and 6/8, 8 in 2/4', () => {
    expect(stepsPerBar([4, 4])).toBe(16);
    expect(stepsPerBar([3, 4])).toBe(12);
    expect(stepsPerBar([6, 8])).toBe(12);
    expect(stepsPerBar([2, 4])).toBe(8);
  });
  test('intro B is half a bar in 4/4 and 6/8 and a whole bar in 2/4 and 3/4; fill one bar, outro two, loops 4 or 8', () => {
    expect(sectionBars('introA', [4, 4])).toBe(1);
    expect(sectionBars('introB', [4, 4])).toBe(0.5);
    expect(sectionBars('introB', [6, 8])).toBe(0.5);
    expect(sectionBars('introB', [2, 4])).toBe(1);
    expect(sectionBars('introB', [3, 4])).toBe(1);
    expect(sectionBars('fill', [3, 4])).toBe(1);
    expect(sectionBars('outro', [4, 4])).toBe(2);
    expect(sectionBars('verse', [4, 4], 8)).toBe(8);
    expect(sectionBars('chorus', [4, 4])).toBe(4);
  });
  test('part 1 offers only saved tones with a valid timbre; nothing saved means nothing to choose', () => {
    expect(part1Tones([])).toEqual([]);
    expect(part1Tones([{ name: '拨片木吉他', timbre: 'GA000' }, { name: '只有效果', timbre: undefined }, { name: '假音质', timbre: 'ZZ999' }])).toEqual(['拨片木吉他']);
  });
  test('bare-timbre voices carry the confirmed hardware codes', () => {
    expect(PART2_TONES.map(t => t.code)).toEqual(['GA010', 'KA000']);
    expect(BASS_TONES.map(t => t.code)).toEqual(['BE010', 'BA010']);
    expect(DRUM_TONES.map(t => t.code)).toEqual(['DA000', 'DA001', 'DE000']);
    expect(HARDWARE_SLOTS).toBe(30);
  });
  test('note 18 is added by the writer and notes 16/20 stay unwritten: none is an editable lane', () => {
    const notes = FRET_LANES.map(l => l.note);
    for (const n of [10, 14, 16, 18, 20]) expect(notes).not.toContain(n);
    expect(notes.sort((a, b) => a - b)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 11, 12, 13, 15]);
  });
  test('editing toggles, copies, pastes and clears steps without touching other bars', () => {
    let d = toggleStep(createDraft(), 'rhythm', 'verse', 'd36', 0, 96);
    d = toggleStep(d, 'rhythm', 'verse', 'd38', 4, 96);
    expect(hitCount(d.cells['rhythm:verse'])).toBe(2);
    d = pasteSteps(d, 'rhythm', 'verse', 16, copySteps(d, 'rhythm', 'verse', 0, 16));
    expect(d.cells['rhythm:verse']?.['d36']?.[16]).toBe(96);
    d = clearSteps(d, 'rhythm', 'verse', 0, 16);
    expect(hitCount(d.cells['rhythm:verse'])).toBe(2);
    expect(toggleStep(d, 'rhythm', 'verse', 'd36', 16, 96).cells['rhythm:verse']?.['d36']?.[16]).toBe(0);
    expect(toggleStep(d, 'rhythm', 'verse', 'd36', 999, 96)).toBe(d);
  });
  test('a shorter metre drops what no longer fits and trims a held bass note', () => {
    let d = toggleStep(createDraft(), 'rhythm', 'fill', 'd36', 15, 96);
    d = toggleStep(d, 'rhythm', 'fill', BASS_LANE.id, 6, 4);
    d = fitDraft({ ...d, meter: [2, 4] });
    expect(draftSteps(d, 'fill')).toBe(8);
    expect(d.cells['rhythm:fill']?.['d36']).toHaveLength(8);
    expect(hitCount(d.cells['rhythm:fill'])).toBe(1);
    expect(d.cells['rhythm:fill']?.[BASS_LANE.id]?.[6]).toBe(2);
  });
});

describe('tone preset library start', () => {
  test('ships exactly the picked acoustic guitar and the piano, each a timbre with an empty chain', () => {
    expect(seedToneLibrary([])).toEqual([
      { name: '拨片木吉他', timbre: 'GA000', savedAt: 0, tile1Order: [], paramValues: {} },
      { name: '钢琴', timbre: 'KA000', savedAt: 0, tile1Order: [], paramValues: {} },
    ].sort((a, b) => a.name.localeCompare(b.name)));
  });
  test('keeps what the user saved, removes only the old automatic copies and never duplicates a name', () => {
    const mine = { name: '我的清音', timbre: 'GE000' }, copy = { name: '轻过载1', timbre: 'GA000', auto: true }, own = { name: '钢琴', timbre: 'KE000' };
    const names = seedToneLibrary([mine, copy, own], p => 'auto' in p).map(p => p.name);
    expect(names.sort()).toEqual(['我的清音', '拨片木吉他', '钢琴'].sort());
    expect(seedToneLibrary([own]).find(p => p.name === '钢琴')).toBe(own);
  });
});
