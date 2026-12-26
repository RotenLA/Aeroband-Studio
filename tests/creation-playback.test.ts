import { describe, expect, test } from 'bun:test';
import { CreationPlayer, auditionVelocity, controlChannels, nearestString, routeEvent, strumStrings, type RouteContext, type Segment } from '../src/lib/creationPlayer';
import type { RhythmEvent } from '../src/lib/creationRhythm';
const chord = [64, 60, 55, 52, 48, 40];
const ev = (note: number, tick = 0, voice: RhythmEvent['voice'] = 'fret', duration = 60): RhythmEvent => ({ note, tick, voice, duration, velocity: 90 });
function harness(events: Segment['events'], controls?: Segment['controls'], context: RouteContext = { bass: true, chord }, loop = true) {
  let now = 0, pump = () => {};
  const sent: { data: number[]; time: number; now: number }[] = [];
  const player = new CreationPlayer({ now: () => now, repeat: run => { pump = run; return 1 as unknown as ReturnType<typeof setInterval>; }, cancel: () => { pump = () => {}; } });
  player.start({ source: () => [{ section: 'verse', steps: 16, events, ...(controls ? { controls } : {}) }], loop, bpm: 120, context: () => context, chordNote: null, send: (data, time) => sent.push({ data, time, now }), onStep: () => {}, onEnd: () => {} });
  // The mute release every playback starts with is checked on its own below.
  sent.length = 0;
  return { player, sent, context, advance: (time: number) => { now = time; pump(); } };
}
describe('AG02 audition rules', () => {
  test('each open note uses independent ±10 then the performance-90 coefficient, bounded to MIDI range', () => {
    expect(auditionVelocity(90, 90, () => 0)).toBe(81);
    expect(auditionVelocity(90, 90, () => 0.5)).toBe(91);
    expect(auditionVelocity(90, 90, () => 0.999)).toBe(101);
    expect(auditionVelocity(127, 127, () => 0.999)).toBe(127);
    let draw = 0;
    const notes = routeEvent('part1', ev(0), { bass: true, chord }, () => [0.99, 0.5, 0, 0.5, 0.99, 0, 0.5, 0.99][draw++] ?? 0.5);
    expect(new Set(notes.map(n => n.velocity)).size).toBeGreaterThan(1);
  });
  test('nearest-string ties prefer the lower string and completely muted chords stay silent', () => {
    expect(nearestString(2, [127, 60, 127, 52, 127, 127])).toBe(3);
    expect(nearestString(2, [127, 60, 127, 127, 48, 127])).toBe(1);
    expect(nearestString(0, [127, 127, 127, 127, 127, 127])).toBeNull();
  });
  test('performance90 B band: 2–4 strings all, 5/6 strings 80% one fewer, 20% all; direction selects bass/treble end', () => {
    for (const n of [2, 3, 4]) expect(strumStrings(chord.map((p, i) => i < n ? p : 127), false, 90, () => 0)).toHaveLength(n);
    expect(strumStrings(chord, false, 90, () => 0)).toEqual([5, 4, 3, 2, 1]);
    expect(strumStrings(chord, true, 90, () => 0)).toEqual([0, 1, 2, 3, 4]);
    expect(strumStrings(chord, false, 90, () => 0.8)).toHaveLength(6);
    expect(strumStrings([64, 60, 55, 52, 48, 127], false, 90, () => 0.79)).toHaveLength(4);
    expect(strumStrings([64, 60, 55, 52, 48, 127], false, 90, () => 0.8)).toHaveLength(5);
  });
  test('A and C performance bands follow the document without changing the fixed audition setting', () => {
    expect(strumStrings(chord, false, 72, () => 0)).toEqual([5, 4, 3, 2]);
    expect(strumStrings(chord, false, 72, () => 0.8)).toHaveLength(5);
    expect(strumStrings(chord, false, 103, () => 0)).toHaveLength(6);
  });
  test('sweep span uniformly divides 30–60ms, one string has zero sweep delay; arpeggios retain their gap', () => {
    const ctx = { bass: true, chord };
    for (const rand of [0, 0.5, 0.999]) {
      const n = routeEvent('part1', ev(0), ctx, () => rand);
      const gap = n[1]!.delayMs;
      expect(n.at(-1)!.delayMs).toBeCloseTo(30 + 30 * rand);
      n.forEach((s, i) => expect(s.delayMs).toBeCloseTo(gap * i));
    }
    expect(routeEvent('part1', ev(0), { bass: true, chord: [64, 127, 127, 127, 127, 127] })[0]?.delayMs).toBe(0);
    expect(routeEvent('part1', { ...ev(12), gap: 2 }, ctx, () => 0.5)[0]?.delayMs).toBe(28);
  });
  test('same string same pitch releases old immediately before new and ignores written duration', () => {
    const h = harness([{ track: 'part1', ev: ev(12) }, { track: 'part1', ev: ev(12, 120) }]);
    h.advance(130);
    expect(h.sent.filter(m => m.data[0] === 0x80)).toHaveLength(0);
    h.advance(190);
    expect(h.sent.map(m => m.data[0])).toEqual([0x90, 0x80, 0x90]);
    expect(h.sent[1]!.time).toBe(h.sent[2]!.time);
    h.advance(500); expect(h.sent).toHaveLength(3); h.player.stop();
  });
  test('KEY and part2 track logical strings separately on their shared channel', () => {
    for (const part of ['part1', 'part2'] as const) {
      const h = harness([{ track: part, ev: ev(12) }, { track: part, ev: ev(11, 120) }, { track: part, ev: ev(12, 240) }], undefined, { bass: true, chord, partType: { part1: 'key', part2: 'key' } });
      h.advance(70); h.advance(190); h.advance(320);
      expect(h.sent.map(m => m.data.slice(0, 2))).toEqual([[part === 'part1' ? 0x97 : 0x9B, 64], [part === 'part1' ? 0x97 : 0x9B, 60], [part === 'part1' ? 0x87 : 0x8B, 64], [part === 'part1' ? 0x97 : 0x9B, 64]]);
      h.player.stop();
    }
  });
  test('only 1/3/8 clear a voice, not 6/13/15/18, and effects still release normally', () => {
    for (const n of [1, 3, 8, 6, 13, 15, 18]) {
      const h = harness([{ track: 'part1', ev: ev(12) }, { track: 'part1', ev: ev(n, 120) }, { track: 'part2', ev: ev(11) }]);
      h.advance(70); h.advance(190);
      expect(h.sent.some(m => m.data[0] === 0x80)).toBe([1, 3, 8].includes(n));
      expect(h.sent.some(m => m.data[0] === 0x8B)).toBe(false);
      h.advance(260); expect(h.sent.some(m => m.data[0] === 0x8E && m.data[1] === n)).toBe(true); h.player.stop();
    }
  });
  test('chord changes clear both voices and cancel not-yet-sounded sweep strings', () => {
    const h = harness([{ track: 'part1', ev: ev(0) }, { track: 'part2', ev: ev(12) }]);
    h.advance(61); const ons = h.sent.filter(m => (m.data[0]! & 0xF0) === 0x90).length;
    h.context.chord = [65, 62, 57, 53, 50, 41]; h.player.refreshContext(); h.advance(120);
    expect(h.sent.filter(m => (m.data[0]! & 0xF0) === 0x90)).toHaveLength(ons);
    expect(h.sent.filter(m => (m.data[0]! & 0xF0) === 0x80)).toHaveLength(ons); h.player.stop();
  });
  test('mute10 uses ch15/ch12 with ordinary release; drums/bass keep their duration', () => {
    const h = harness([{ track: 'part1', ev: ev(10, 0, 'mute') }, { track: 'part2', ev: ev(10, 0, 'mute') }, { track: 'rhythm', ev: ev(36, 0, 'drum') }, { track: 'rhythm', ev: ev(48, 0, 'bass') }]);
    h.advance(70); expect(h.sent.map(m => m.data[0])).toEqual([0x9F, 0x9C, 0x99, 0x9A]);
    h.advance(130); expect(h.sent.slice(4).map(m => m.data[0])).toEqual([0x8F, 0x8C, 0x89, 0x8A]); h.player.stop();
  });
  test('CC fans out by voice and FRET/KEY, preserving controller and value', () => {
    const ctx: RouteContext = { bass: true, chord };
    expect(controlChannels('part1', ctx)).toEqual([0, 1, 2, 3, 4, 5]);
    expect(controlChannels('part1', { ...ctx, partType: { part1: 'key', part2: 'fret' } })).toEqual([7]);
    expect(controlChannels('part2', ctx)).toEqual([11]); expect(controlChannels('rhythm', ctx)).toEqual([9, 10]);
    const h = harness([], [{ track: 'part1', ev: { tick: 0, controller: 64, value: 127 } }]);
    h.advance(70); expect(h.sent.map(m => m.data)).toEqual([0, 1, 2, 3, 4, 5].map(ch => [0xB0 | ch, 64, 127])); h.player.stop();
  });
  test('stop drops delayed attacks, releases held notes then CC64/123, never CC120 or future sends', () => {
    const h = harness([{ track: 'part1', ev: ev(0) }]); h.advance(61); h.player.stop();
    const count = h.sent.length; h.advance(1000); expect(h.sent).toHaveLength(count);
    expect(h.sent.every(m => m.time <= m.now)).toBe(true);
    expect(h.sent.filter(m => (m.data[0]! & 0xF0) === 0xB0).map(m => m.data[1])).toEqual([64, 123]);
  });
  test('stopping always releases the mute on both voices, even after the mute note itself has ended', () => {
    const h = harness([{ track: 'part1', ev: ev(10, 0, 'mute') }]);
    h.advance(70); h.advance(200); h.sent.length = 0; h.player.stop();
    expect(h.sent.filter(m => m.data[1] === 10).map(m => m.data)).toEqual([[0x8F, 10, 0], [0x8C, 10, 0]]);
  });
  test('a new segment chord releases the ringing strings and is tapped on channel 15', () => {
    let now = 0, pump = () => {};
    const sent: number[][] = [];
    const player = new CreationPlayer({ now: () => now, repeat: run => { pump = run; return 1 as unknown as ReturnType<typeof setInterval>; }, cancel: () => { pump = () => {}; } });
    const seg = (strings: number[], tap: number): Segment => ({ section: 'verse', steps: 16, events: [{ track: 'part1', ev: ev(12) }], chord: { strings, tap } });
    player.start({ source: () => [seg(chord, 108), seg([67, 62, 59, 55, 50, 43], 115)], loop: false, bpm: 120, context: { bass: true, chord }, chordNote: null, send: data => sent.push(data), onStep: () => {}, onEnd: () => {} });
    for (let t = 0; t <= 2200; t += 10) { now = t; pump(); }
    const ons = sent.filter(d => (d[0]! & 0xF0) === 0x90).map(d => [d[0]! & 15, d[1]]);
    expect(ons).toEqual([[15, 108], [0, 64], [15, 115], [0, 67]]);
    const release = sent.findIndex(d => d[0] === 0x80 && d[1] === 64), next = sent.findIndex(d => d[0] === 0x90 && d[1] === 67);
    expect(release).toBeGreaterThan(-1); expect(release).toBeLessThan(next);
    player.stop();
  });
  test('a tempo change during playback applies from there on', () => {
    let now = 0, pump = () => {}, tempo = 120;
    const sent: number[][] = [];
    const player = new CreationPlayer({ now: () => now, repeat: run => { pump = run; return 1 as unknown as ReturnType<typeof setInterval>; }, cancel: () => { pump = () => {}; } });
    player.start({ source: () => [{ section: 'verse', steps: 16, events: [{ track: 'rhythm', ev: ev(36, 960, 'drum') }] }], loop: false, bpm: () => tempo, context: { bass: true, chord }, chordNote: null, send: data => sent.push(data), onStep: () => {}, onEnd: () => {} });
    sent.length = 0;
    // Half a bar at 120 is reached at 60 + 1000 ms; doubling the tempo halfway there brings it to 810 ms.
    now = 560; pump(); tempo = 240; pump(); now = 800; pump(); expect(sent).toHaveLength(0);
    now = 820; pump(); expect(sent.map(d => d[0])).toEqual([0x99]);
    player.stop();
  });
  test('complete arrangement releases held open strings at the end', () => {
    const h = harness([{ track: 'part1', ev: ev(12) }], undefined, { bass: true, chord }, false);
    h.advance(70); h.advance(2060); expect(h.player.playing).toBe(false);
    expect(h.sent.some(m => m.data[0] === 0x80 && m.data[1] === 64)).toBe(true);
  });
});
