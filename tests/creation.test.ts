import { describe, expect, test } from 'bun:test';
import {
  BASS_LANE, BASS_TONES, BASS_VEL_LANE, DRUM_TONES, FRET_LANES, HARDWARE_SLOTS, PART2_TONES, clearSteps, copySteps, createDraft, draftSteps, fitDraft, hasBassResend, hitCount,
  kindForMode, part1Tones, pasteSteps, replaceCell, sectionBars, setStep, stepsPerBar, sustainVelocity, toggleStep, tracksFor,
} from '../src/lib/creation';
import { FRET_TECH, PREVIEW_CHORD, fitBars, parseRhythmTxt, pickNoiseRow, pickNoiseVelocity, sectionEvents, serializeRhythmTxt } from '../src/lib/creationRhythm';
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

describe('creation rhythm data', () => {
  const fret = (hits: [string, number, number][]) => hits.reduce((d, [lane, step, v]) => toggleStep(d, 'part1', 'verse', lane, step, v), createDraft());
  test('pick noise 18 follows every open down or up strum at 80% of its velocity minus 5, and nothing else', () => {
    expect(pickNoiseVelocity(100)).toBe(75);
    expect(pickNoiseVelocity(82)).toBe(61);
    expect(pickNoiseVelocity(1)).toBe(1);
    const d = fret([['f0', 0, 100], ['f1', 2, 100], ['f2', 4, 60], ['f3', 6, 100], ['f12', 8, 100], ['f13', 10, 100]]);
    const picks = sectionEvents('part1', d.cells['part1:verse'], draftSteps(d, 'verse')).filter(e => e.note === 18);
    expect(picks.map(e => [e.tick, e.velocity])).toEqual([[0, 75], [480, 43]]);
    expect(pickNoiseRow(d.cells['part1:verse'], 16).filter(v => v > 0)).toEqual([75, 43]);
  });
  test('notes 16 and 20 are never written', () => {
    const d = FRET_LANES.reduce((acc, l, i) => toggleStep(acc, 'part1', 'verse', l.id, i, 90), createDraft());
    const notes = new Set(sectionEvents('part1', d.cells['part1:verse'], 64).map(e => e.note));
    expect(notes.has(16)).toBe(false);
    expect(notes.has(20)).toBe(false);
    expect(notes.has(18)).toBe(true);
  });
  test('open strums, single-string picks and pick noise send no note-off; the other techniques do', () => {
    const d = FRET_LANES.reduce((acc, l, i) => toggleStep(acc, 'part1', 'verse', l.id, i, 90), createDraft());
    const off = new Map(sectionEvents('part1', d.cells['part1:verse'], 64).map(e => [e.note, e.off]));
    for (const n of [0, 2, 4, 5, 7, 9, 11, 12, 18]) expect(off.get(n)).toBe(false);
    for (const n of [1, 3, 6, 8, 13, 15]) expect(off.get(n)).toBe(true);
  });
  test('a drum-machine bass note always lands in the sustain layer 49–110', () => {
    expect(sustainVelocity(1)).toBe(49);
    expect(sustainVelocity(127)).toBe(110);
    expect(sustainVelocity(64)).toBe(80);
    let d = toggleStep(createDraft(), 'rhythm', 'verse', BASS_LANE.id, 0, 4, 127);
    d = toggleStep(d, 'rhythm', 'verse', BASS_LANE.id, 8, 2, 10);
    d = toggleStep(d, 'rhythm', 'verse', 'd36', 0, 127);
    const ev = sectionEvents('rhythm', d.cells['rhythm:verse'], draftSteps(d, 'verse'));
    expect(ev.filter(e => e.voice === 'bass').map(e => [e.tick, e.velocity, e.duration])).toEqual([[0, 110, 470], [960, 49, 230]]);
    expect(ev.find(e => e.voice === 'drum')).toMatchObject({ note: 36, velocity: 127 });
    expect(hitCount(d.cells['rhythm:verse'])).toBe(3);
    d = setStep(d, 'rhythm', 'verse', BASS_VEL_LANE, 0, sustainVelocity(64));
    expect(sectionEvents('rhythm', d.cells['rhythm:verse'], 64).find(e => e.voice === 'bass')?.velocity).toBe(80);
    expect(toggleStep(d, 'rhythm', 'verse', BASS_LANE.id, 0, 4).cells['rhythm:verse']?.[BASS_VEL_LANE]?.[0]).toBe(0);
  });
  test('rhythm txt round-trips techniques and velocities, without pick noise', () => {
    const d = fret([['f0', 0, 91], ['f2', 6, 93], ['f1', 12, 80], ['f12', 16, 102], ['f15', 30, 47]]);
    const text = serializeRhythmTxt({ bpm: 112, meter: [4, 4], steps: 32, cell: d.cells['part1:verse'] });
    expect(text).toContain('{NOTES        ,DN_STRUM         ,RHYTHM   ,91     ,0      ,110   },');
    expect(text).toContain('{RHY_MARKER   ,END              ,NONE     ,NONE   ,3840   ,3840  },');
    expect(text).not.toContain('PICKN');
    const back = parseRhythmTxt(text);
    expect([back.bpm, back.meter, back.steps, back.skipped]).toEqual([112, [4, 4], 32, 0]);
    for (const lane of ['f0', 'f2', 'f1', 'f12', 'f15']) expect(back.cell[lane]).toEqual(d.cells['part1:verse']?.[lane]?.slice(0, 32));
  });
  test('a reference txt is snapped to sixteenths and unknown technique names are skipped, not guessed', () => {
    const doc = parseRhythmTxt(`{MIDI_PARAM       ,SET_TEMPO        ,NONE     ,NONE   ,0      ,535714},
{MIDI_PARAM       ,TIME_SIGNATURE   ,4        ,NONE   ,0      ,4     },
{NOTES            ,DN_STRUM         ,RHYTHM   ,91     ,2      ,120   },
{NOTES            ,HIT_RIM          ,RHYTHM   ,60     ,10     ,120   },
{NOTES            ,UP_STRUM         ,RHYTHM   ,93     ,734    ,840   },
{RHY_MARKER       ,END              ,NONE     ,NONE   ,3840   ,3840  },`);
    expect([doc.bpm, doc.steps, doc.skipped]).toEqual([112, 32, 1]);
    expect(doc.cell['f0']?.[0]).toBe(91);
    expect(doc.cell['f2']?.[6]).toBe(93);
  });
  test('a 4/4 pattern brought into 3/4 keeps the first three beats of every bar on the bar line', () => {
    const cell = { f0: Array.from({ length: 32 }, (_, i) => i % 4 === 0 ? 80 + i : 0) };
    const fitted = fitBars(cell, 32, 16, 12);
    expect(fitted.steps).toBe(24);
    expect(fitted.cell['f0']?.[0]).toBe(80);
    expect(fitted.cell['f0']?.[12]).toBe(96);
    expect(fitted.cell['f0']?.filter(v => v > 0)).toHaveLength(6);
    const d = replaceCell({ ...createDraft(), meter: [3, 4] }, 'part1', 'fill', fitted.cell);
    expect(d.cells['part1:fill']?.['f0']).toHaveLength(12);
  });
  test('every editable technique has a protocol name, and the audition chord is zero-based channel 15 from note 108', () => {
    for (const l of FRET_LANES) expect(FRET_TECH[l.note]).toBeTruthy();
    expect(PREVIEW_CHORD.channel).toBe(15);
    expect(PREVIEW_CHORD.notes[0]).toBe(108);
    expect(PREVIEW_CHORD.notes).toHaveLength(7);
  });
});
