import { describe, expect, test } from 'bun:test';
import {
  ARP_CODE, BASS_LANE, BASS_PITCH_LANE, BASS_SUSTAIN, BASS_TONES, BASS_VEL_LANE, DRUM_TONES, FRET_LANES, FRET_ROWS, HARDWARE_SLOTS, METERS, PART2_TONES, SECTIONS, arpStep, clampFretVel, clearSteps, copySteps, createDraft,
  draftSteps, fitDraft, fretMuteAt, fretStepAt, hasBassResend, hitCount, kindForMode, nudgeFretStep, part1Tones, pasteSteps, replaceCell, sectionBars, setFretStep, setStep, stepsPerBar, sustainVelocity, toggleFretMute,
  toggleStep, tracksFor, varyVelocities, sectionsFor, setPartBars, type Draft, type FretStep,
} from '../src/lib/creation';
import { FRET_TECH, MUTE_NOTE, PREVIEW_CHORD, fitBars, fretCell, parseRhythmTxt, pickNoiseVelocity, sectionEvents, serializeRhythmTxt } from '../src/lib/creationRhythm';
import { A_TO_C, FRET_PRESETS, fretPool, generateFret, generateRhythm, rhythmMaterial } from '../src/lib/creationGenerate';
import { CHANNELS, routeEvent, type Segment } from '../src/lib/creationPlayer';
import { wholeAudition } from '../src/lib/creationAudition';
import { DEFAULT_CHORDS, chordMidi } from '../src/lib/chords';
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
    expect(draftSteps(d, 'rhythm', 'fill')).toBe(8);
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
  const fret = (hits: [number, FretStep][]) => hits.reduce((d, [step, value]) => setFretStep(d, 'part1', 'verse', step, value), createDraft());
  const events = (d: Draft, track: 'part1' | 'part2' | 'rhythm' = 'part1') => sectionEvents(track, d.cells[`${track}:verse`], draftSteps(d, track, 'verse'));
  test('pick noise 18 follows every open down or up strum at 80% of its velocity, with its own note-off, and nothing else', () => {
    expect(pickNoiseVelocity(100)).toBe(80);
    expect(pickNoiseVelocity(82)).toBe(66);
    expect(pickNoiseVelocity(1)).toBe(1);
    const d = fret([[0, { note: 0, vel: 100 }], [2, { note: 1, vel: 100 }], [4, { note: 2, vel: 60 }], [6, { note: 3, vel: 100 }], [8, { note: 12, vel: 100 }], [10, { note: 13, vel: 100 }]]);
    const picks = events(d).filter(e => e.note === 18);
    expect(picks.map(e => [e.tick, e.velocity, e.duration])).toEqual([[0, 80, 60], [480, 48, 60]]);
  });
  test('notes 16 and 20 are never written, and every technique note is released a thirty-second note later', () => {
    const d = FRET_LANES.reduce((acc, l, i) => setFretStep(acc, 'part1', 'verse', i, { note: l.note, vel: 90 }), createDraft());
    const ev = events(d), notes = new Set(ev.map(e => e.note));
    expect(notes.has(16)).toBe(false);
    expect(notes.has(20)).toBe(false);
    expect(notes.has(18)).toBe(true);
    expect(new Set(ev.map(e => e.duration))).toEqual(new Set([60]));
  });
  test('technique velocity stays inside 22–108', () => {
    expect(clampFretVel(1)).toBe(22);
    expect(clampFretVel(127)).toBe(108);
    const d = fret([[0, { note: 0, vel: 127 }], [1, { note: 2, vel: 3 }]]);
    expect(events(d).filter(e => e.voice === 'fret').map(e => e.velocity)).toEqual([108, 22]);
  });
  test('one step holds one technique: writing replaces, clearing empties, the mute bar under it is untouched', () => {
    let d = toggleFretMute(fret([[4, { note: 0, vel: 80 }]]), 'part1', 'verse', 4);
    d = setFretStep(d, 'part1', 'verse', 4, { note: 12, vel: 70 });
    expect(fretStepAt(d.cells['part1:verse'], 4)).toEqual({ note: 12, vel: 70 });
    expect(hitCount(d.cells['part1:verse'])).toBe(1);
    d = setFretStep(d, 'part1', 'verse', 4, null);
    expect(fretStepAt(d.cells['part1:verse'], 4)).toBeNull();
    expect(fretMuteAt(d.cells['part1:verse'], 4)).toBe(true);
    expect(hitCount(d.cells['part1:verse'])).toBe(0);
  });
  test('the mute bar holds note 10 at velocity 100 over a run, releases it 10 ticks early and delays techniques inside by 5 ticks', () => {
    let d = fret([[2, { note: 0, vel: 80 }], [3, { note: 12, vel: 80 }], [6, { note: 2, vel: 80 }]]);
    for (const step of [2, 3, 9]) d = toggleFretMute(d, 'part1', 'verse', step);
    const ev = events(d);
    expect(ev.filter(e => e.note === MUTE_NOTE).map(e => [e.tick, e.velocity, e.duration])).toEqual([[240, 100, 230], [1080, 100, 110]]);
    expect(ev.filter(e => e.voice === 'fret').map(e => e.tick)).toEqual([245, 365, 720]);
    expect(ev.find(e => e.voice === 'pick')?.tick).toBe(245);
  });
  test('an arpeggio rolls its strings 6 → 1 going down and 1 → 6 going up, each with its own velocity and one gap after the other', () => {
    const down = fret([[0, { note: ARP_CODE, vel: 90, arp: [90, 0, 70, 60, 0, 50] }]]);
    expect(events(down).map(e => [e.note, e.velocity, e.gap])).toEqual([[4, 90, 0], [7, 70, 1], [9, 60, 2], [12, 50, 3]]);
    const up = fret([[0, { note: ARP_CODE, vel: 90, arp: [90, 0, 70, 60, 0, 50], up: true }]]);
    expect(events(up).map(e => e.note)).toEqual([12, 9, 7, 4]);
    expect(events(up).some(e => e.note === 18)).toBe(false);
  });
  test('dragging a plain technique moves its velocity; an arpeggio scales all strings by the same percentage and keeps a string', () => {
    expect(nudgeFretStep({ note: 0, vel: 80 }, 10)).toEqual({ note: 0, vel: 90 });
    expect(nudgeFretStep({ note: 0, vel: 80 }, 99).vel).toBe(108);
    const arp = nudgeFretStep({ note: ARP_CODE, vel: 80, arp: [80, 0, 40, 0, 0, 60] }, 20);
    expect(arp.arp).toEqual([100, 0, 50, 0, 0, 75]);
    expect(arp.vel).toBe(100);
    expect(arpStep(80, [false, false, false, false, false, false]).arp?.every(v => v === 0)).toBe(true);
    const kept = setFretStep(createDraft(), 'part1', 'verse', 0, { note: ARP_CODE, vel: 80, arp: [0, 0, 0, 0, 0, 0] });
    expect(fretStepAt(kept.cells['part1:verse'], 0)?.arp?.filter(Boolean)).toHaveLength(1);
  });
  test('fine-tuning changes velocities only: same notes, same ranges', () => {
    let d = fret([[0, { note: 0, vel: 108 }], [4, { note: ARP_CODE, vel: 60, arp: [60, 0, 0, 0, 0, 30] }]]);
    d = varyVelocities(d, 'part1', 'verse', 0, 16, () => 1);
    expect(fretStepAt(d.cells['part1:verse'], 0)).toEqual({ note: 0, vel: 108 });
    expect(fretStepAt(d.cells['part1:verse'], 4)).toMatchObject({ vel: 66, arp: [66, 0, 0, 0, 0, 36] });
    let r = toggleStep(toggleStep(createDraft(), 'rhythm', 'verse', 'd36', 0, 100), 'rhythm', 'verse', BASS_LANE.id, 0, 4, 110);
    r = varyVelocities(r, 'rhythm', 'verse', 0, 16, () => 1);
    expect(r.cells['rhythm:verse']?.['d36']?.[0]).toBe(106);
    expect(r.cells['rhythm:verse']?.[BASS_VEL_LANE]?.[0]).toBe(110);
    expect(r.cells['rhythm:verse']?.[BASS_LANE.id]?.[0]).toBe(4);
  });
  test('a drum-machine bass note always lands in the sustain layer 49–110 and is written on the root of C', () => {
    expect(sustainVelocity(1)).toBe(49);
    expect(sustainVelocity(127)).toBe(110);
    expect(sustainVelocity(64)).toBe(80);
    let d = toggleStep(createDraft(), 'rhythm', 'verse', BASS_LANE.id, 0, 4, 127);
    d = toggleStep(d, 'rhythm', 'verse', BASS_LANE.id, 8, 2, 10);
    d = toggleStep(d, 'rhythm', 'verse', 'd36', 0, 127);
    const ev = events(d, 'rhythm');
    expect(ev.filter(e => e.voice === 'bass').map(e => [e.tick, e.note, e.velocity, e.duration])).toEqual([[0, 48, 110, 470], [960, 48, 49, 230]]);
    expect(ev.find(e => e.voice === 'drum')).toMatchObject({ note: 36, velocity: 127 });
    expect(hitCount(d.cells['rhythm:verse'])).toBe(3);
    d = setStep(d, 'rhythm', 'verse', BASS_VEL_LANE, 0, sustainVelocity(64));
    d = setStep(d, 'rhythm', 'verse', BASS_PITCH_LANE, 0, 55);
    expect(events(d, 'rhythm').find(e => e.voice === 'bass')).toMatchObject({ velocity: 80, note: 55 });
    expect(toggleStep(d, 'rhythm', 'verse', BASS_LANE.id, 0, 4).cells['rhythm:verse']?.[BASS_VEL_LANE]?.[0]).toBe(0);
  });
  test('rhythm txt round-trips techniques, velocities and arpeggios, without pick noise', () => {
    const d = fret([[0, { note: 0, vel: 91 }], [6, { note: 2, vel: 93 }], [12, { note: 1, vel: 80 }], [16, { note: 12, vel: 102 }], [20, { note: ARP_CODE, vel: 90, arp: [90, 0, 70, 0, 0, 50], up: true }], [30, { note: 15, vel: 47 }]]);
    const text = serializeRhythmTxt({ bpm: 112, meter: [4, 4], steps: 32, cell: d.cells['part1:verse'] });
    expect(text).toContain('{NOTES        ,DN_STRUM         ,RHYTHM   ,91     ,0      ,110   },');
    expect(text).toContain('{RHY_MARKER   ,END              ,NONE     ,NONE   ,3840   ,3840  },');
    expect(text).not.toContain('PICKN');
    const back = parseRhythmTxt(text);
    expect([back.bpm, back.meter, back.steps, back.skipped]).toEqual([112, [4, 4], 32, 0]);
    for (const step of [0, 6, 12, 16, 20, 30]) expect(fretStepAt(back.cell, step)).toEqual(fretStepAt(d.cells['part1:verse'], step));
    expect(hitCount(back.cell)).toBe(6);
  });
  test('a reference txt is snapped to sixteenths and unknown technique names are skipped, not guessed', () => {
    const doc = parseRhythmTxt(`{MIDI_PARAM       ,SET_TEMPO        ,NONE     ,NONE   ,0      ,535714},
{MIDI_PARAM       ,TIME_SIGNATURE   ,4        ,NONE   ,0      ,4     },
{NOTES            ,DN_STRUM         ,RHYTHM   ,91     ,2      ,120   },
{NOTES            ,HIT_RIM          ,RHYTHM   ,60     ,10     ,120   },
{NOTES            ,UP_STRUM         ,RHYTHM   ,93     ,734    ,840   },
{RHY_MARKER       ,END              ,NONE     ,NONE   ,3840   ,3840  },`);
    expect([doc.bpm, doc.steps, doc.skipped]).toEqual([112, 32, 1]);
    expect(fretStepAt(doc.cell, 0)).toEqual({ note: 0, vel: 91 });
    expect(fretStepAt(doc.cell, 6)).toEqual({ note: 2, vel: 93 });
  });
  test('a 4/4 pattern brought into 3/4 keeps the first three beats of every bar on the bar line', () => {
    const cell = fretCell(Array.from({ length: 32 }, (_, i) => i % 4 === 0 ? { note: 0, vel: 60 + i } : null));
    const fitted = fitBars(cell, 32, 16, 12);
    expect(fitted.steps).toBe(24);
    expect(fretStepAt(fitted.cell, 0)?.vel).toBe(60);
    expect(fretStepAt(fitted.cell, 12)?.vel).toBe(76);
    expect(hitCount(fitted.cell)).toBe(6);
    const d = replaceCell({ ...createDraft(), meter: [3, 4] }, 'part1', 'fill', fitted.cell);
    expect(d.cells['part1:fill']?.[FRET_ROWS.note]).toHaveLength(12);
  });
  test('every editable technique has a protocol name, and the audition chord is zero-based channel 15 from note 108', () => {
    for (const l of FRET_LANES) expect(FRET_TECH[l.note]).toBeTruthy();
    expect(PREVIEW_CHORD.channel).toBe(15);
    expect(PREVIEW_CHORD.notes[0]).toBe(108);
    expect(PREVIEW_CHORD.notes).toHaveLength(7);
  });
});

describe('creation generation', () => {
  const allIds = SECTIONS.map(s => s.id);
  test('a drum machine is cut from the disc material first, with its bass moved from the root of A to the root of C', () => {
    const d = createDraft(), material = rhythmMaterial(d.style, d.meter);
    expect(material.length).toBeGreaterThan(0);
    expect(A_TO_C).toBe(3);
    const r = generateRhythm(d, allIds, 0);
    expect(r.material).toBe(true);
    expect(r.source).toBe(material[0]!.disc.name);
    for (const id of allIds) expect(hitCount(r.draft.cells[`rhythm:${id}`])).toBeGreaterThan(0);
    const source = material[0]!.bass!.sections['verse']!.notes[0]!, cell = r.draft.cells['rhythm:verse']!;
    const first = cell[BASS_PITCH_LANE]!.findIndex(p => p > 0);
    expect(cell[BASS_PITCH_LANE]![first]).toBe(source[1]! + 3);
    expect(generateRhythm(d, allIds, 1).source).not.toBe(r.source);
  });
  test('every metre generates every section, and a metre without material falls back to the reference algorithm', () => {
    for (const meter of METERS) {
      const d = { ...createDraft(), meter };
      const count = rhythmMaterial(d.style, meter).length, r = generateRhythm(d, allIds, count);
      expect(r.material).toBe(false);
      for (const id of allIds) {
        const cell = r.draft.cells[`rhythm:${id}`], total = draftSteps(d, 'rhythm', id);
        expect(cell).toBeDefined();
        for (const row of Object.values(cell!)) expect(row).toHaveLength(total);
      }
      for (const id of ['verse', 'chorus', 'bridge', 'fill', 'outro'] as const) expect(hitCount(r.draft.cells[`rhythm:${id}`])).toBeGreaterThan(0);
    }
    expect(rhythmMaterial(0, [2, 4])).toHaveLength(0);
    expect(generateRhythm({ ...createDraft(), meter: [2, 4] }, allIds, 0).material).toBe(false);
  });
  test('generated bass is all sustain (49–110), never overlaps and never runs past its section', () => {
    for (const meter of METERS) for (const variant of [0, 40]) {
      const d = { ...createDraft(), meter }, r = generateRhythm(d, allIds, variant);
      for (const id of allIds) {
        const cell = r.draft.cells[`rhythm:${id}`] ?? {}, len = cell[BASS_LANE.id] ?? [], vel = cell[BASS_VEL_LANE] ?? [];
        let busy = 0;
        len.forEach((n, i) => {
          if (!n) return;
          expect(i).toBeGreaterThanOrEqual(busy);
          expect(i + n).toBeLessThanOrEqual(len.length);
          expect(vel[i]).toBeGreaterThanOrEqual(BASS_SUSTAIN.min);
          expect(vel[i]).toBeLessThanOrEqual(BASS_SUSTAIN.max);
          busy = i + n;
        });
      }
    }
  });
  test('the pattern library has 206 firmware-verified patterns and covers picking and strumming in every metre', () => {
    expect(FRET_PRESETS).toHaveLength(206);
    for (const meter of METERS) for (const track of ['part1', 'part2'] as const) {
      const d = { ...createDraft(), meter }, r = generateFret(d, track, ['pick', 'strum'], 0);
      expect(r.material).toBe(true);
      for (const id of ['pick', 'strum'] as const) {
        expect(fretPool(id, meter, 100).length).toBeGreaterThan(0);
        const cell = r.draft.cells[`${track}:${id}`]!;
        expect(cell[FRET_ROWS.note]).toHaveLength(draftSteps(d, track, id));
        expect(hitCount(cell)).toBeGreaterThan(0);
        for (const v of cell[FRET_ROWS.vel]!) if (v) { expect(v).toBeGreaterThanOrEqual(22); expect(v).toBeLessThanOrEqual(108); }
      }
    }
    expect(new Set(fretPool('pick', [4, 4], 100).map(p => p.c))).toEqual(new Set(['分解', '琶音']));
    expect(new Set(fretPool('strum', [4, 4], 100).map(p => p.c))).toEqual(new Set(['扫弦']));
  });
  test('generating one section leaves the others alone', () => {
    const d = toggleStep(createDraft(), 'rhythm', 'chorus', 'd36', 0, 96);
    const r = generateRhythm(d, ['verse'], 0);
    expect(r.draft.cells['rhythm:chorus']).toBe(d.cells['rhythm:chorus']);
  });
});

describe('creation audition routing', () => {
  const chord = chordMidi(DEFAULT_CHORDS[0]!), ctx = { bass: true, chord };
  const ev = (note: number, voice: 'fret' | 'pick' | 'mute' | 'drum' | 'bass' = 'fret', gap?: number) => ({ voice, note, tick: 0, duration: 60, velocity: 90, ...(gap === undefined ? {} : { gap }) });
  test('drums 9 and bass 10 keep written velocity; free mode sends no bass', () => {
    expect(routeEvent('rhythm', ev(36, 'drum'), ctx)).toEqual([{ channel: 9, note: 36, velocity: 90, delayMs: 0, jitter: false }]);
    expect(routeEvent('rhythm', ev(48, 'bass'), ctx)[0]?.channel).toBe(10);
    expect(routeEvent('rhythm', ev(48, 'bass'), { ...ctx, bass: false })).toEqual([]);
  });
  test('both voices expand open techniques to chord pitches; effects remain direct', () => {
    for (const part of ['part1', 'part2'] as const) {
      for (const n of [1, 3, 6, 8, 13, 15, 18]) expect(routeEvent(part, ev(n), ctx)[0]).toMatchObject({ channel: part === 'part1' ? 14 : 12, note: n, velocity: 90 });
      expect(routeEvent(part, ev(10, 'mute'), ctx)[0]?.channel).toBe(part === 'part1' ? 15 : 12);
      expect(routeEvent(part, ev(12), ctx, () => 0.5)[0]).toMatchObject({ channel: part === 'part1' ? 0 : 11, note: 64, string: 0 });
      // Unplayed string 6 resolves to the nearest playable string 5.
      expect(routeEvent(part, ev(4), ctx, () => 0.5)[0]).toMatchObject({ note: 48, string: 4 });
    }
  });
  test('strum total time is 30–60ms evenly shared and down/up keep the correct ends', () => {
    const down = routeEvent('part1', ev(0), ctx, () => 0.5), up = routeEvent('part1', ev(2), ctx, () => 0.5);
    expect(down.map(n => [n.channel, n.note, n.delayMs])).toEqual([[4, 48, 0], [3, 52, 15], [2, 55, 30], [1, 60, 45]]);
    expect(up.map(n => n.channel)).toEqual([0, 1, 2, 3]);
    expect(routeEvent('part1', ev(9, 'fret', 2), ctx, () => 0.5)[0]).toMatchObject({ channel: 2, note: 55, delayMs: 28 });
  });
});

describe('part patterns', () => {
  test('a guitar part has a picking and a strumming pattern of 2 or 4 bars, no song sections', () => {
    expect(sectionsFor('part1').map(x => x.id)).toEqual(['pick', 'strum']);
    expect(sectionsFor('part2').map(x => x.id)).toEqual(['pick', 'strum']);
    expect(sectionsFor('rhythm')).toHaveLength(7);
    const d = setPartBars(createDraft(), 'part1', 'pick', 4);
    expect(draftSteps(d, 'part1', 'pick')).toBe(64);
    expect(draftSteps(d, 'part1', 'strum')).toBe(32);
    expect(draftSteps(d, 'part2', 'pick')).toBe(32);
  });
  test('going from 4 bars back to 2 cuts what lies beyond', () => {
    let d = setPartBars(createDraft(), 'part1', 'strum', 4);
    d = setFretStep(d, 'part1', 'strum', 0, { note: 0, vel: 80 });
    d = setFretStep(d, 'part1', 'strum', 40, { note: 2, vel: 80 });
    d = setPartBars(setPartBars(d, 'part1', 'strum', 2), 'part1', 'strum', 4);
    expect(fretStepAt(d.cells['part1:strum'], 0)?.note).toBe(0);
    expect(fretStepAt(d.cells['part1:strum'], 40)).toBeNull();
  });
});

describe('whole-piece audition', () => {
  const full = () => {
    let d = createDraft();
    d.tones = { ...d.tones, part1: 'saved', part2Strum: 'GA010' };
    for (const id of ['verse', 'chorus', 'outro'] as const) {
      d = toggleStep(d, 'rhythm', id, 'd36', 0, 96);
      d = toggleStep(d, 'rhythm', id, BASS_LANE.id, 0, 4);
      d = toggleStep(d, 'rhythm', id, BASS_LANE.id, 16 % draftSteps(d, 'rhythm', id), 4);
    }
    for (const part of ['part1', 'part2'] as const) {
      d = setFretStep(d, part, 'pick', 0, { note: 12, vel: 80 });
      d = setFretStep(d, part, 'strum', 0, { note: 0, vel: 80 });
    }
    return d;
  };
  const o = { style: false, bass: true, transpose: 0 };
  const notes = (seg: Segment, voice: string) => seg.events.filter(e => e.ev.voice === voice).map(e => e.ev);
  test('drum machine: one bar of verse on C, one of chorus on G, then the whole outro on C', () => {
    const plan = wholeAudition(full(), o);
    expect(plan.map(s => [s.section, s.steps, s.chord?.tap])).toEqual([['verse', 16, 108], ['chorus', 16, 115], ['outro', 32, 108]]);
    expect(plan[1]!.chord!.strings).toEqual(chordMidi(DEFAULT_CHORDS[4]!));
    expect(plan.every(s => s.events.every(e => e.track === 'rhythm'))).toBe(true);
  });
  test('the bass follows the chord and ends on one long root in the second outro bar', () => {
    const [verse, chorus, outro] = wholeAudition(full(), o);
    expect(notes(verse!, 'bass')[0]!.note % 12).toBe(0);
    expect(notes(chorus!, 'bass')[0]!.note % 12).toBe(7);
    const tail = notes(outro!, 'bass').filter(e => e.tick >= 1920);
    expect(tail.map(e => [e.note % 12, e.tick, e.duration])).toEqual([[0, 1920, 1910]]);
  });
  test('free mode has no bass and announces no chord', () => {
    const plan = wholeAudition(full(), { ...o, bass: false });
    expect(plan.flatMap(s => notes(s, 'bass'))).toEqual([]);
    expect(plan.map(s => s.chord?.tap)).toEqual([null, null, null]);
  });
  test('style pack: parts pick on C, strum on G, then strum on C and close with one down strum of C', () => {
    const [verse, chorus, outro] = wholeAudition(full(), { ...o, style: true });
    const part = (seg: Segment, tick: number) => seg.events.filter(e => e.track === 'part1' && e.ev.tick === tick && e.ev.voice === 'fret').map(e => e.ev.note);
    expect(part(verse!, 0)).toEqual([12]);
    expect(part(chorus!, 0)).toEqual([0]);
    expect(part(outro!, 0)).toEqual([0]);
    expect(part(outro!, 1920)).toEqual([0]);
    expect(outro!.events.filter(e => e.track !== 'rhythm' && e.ev.tick > 1920)).toEqual([]);
  });
  test('transpose moves the chord strings and the bass together', () => {
    const [plain] = wholeAudition(full(), o), [up] = wholeAudition(full(), { ...o, transpose: 2 });
    expect(up!.chord!.strings).toEqual(plain!.chord!.strings.map(n => n === 127 ? 127 : n + 2));
    expect(notes(up!, 'bass')[0]!.note).toBe(notes(plain!, 'bass')[0]!.note + 2);
  });
  test('an empty draft has nothing to play', () => {
    expect(wholeAudition(createDraft(), { ...o, style: true })).toEqual([]);
  });
});
