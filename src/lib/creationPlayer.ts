/** MIDI-only audition. Written durations and hardware-style string releases are deliberately separate. */
import { MUTE } from './chords';
import { STRING_NOTES, type PartPattern, type SectionId, type TrackId } from './creation';
import { ARP_GAP_MS, ARP_JITTER_MS, MUTE_NOTE, PPQ, STEP_TICKS, type RhythmEvent } from './creationRhythm';

export const CHANNELS = { drum: 9, bass: 10, part2Open: 11, part2Other: 12, part1Other: 14, part1Mute: 15, part1Key: 7 } as const;
const OPEN_TECHS: ReadonlySet<number> = new Set([0, 2, 4, 5, 7, 9, 11, 12]);
const CLEAR_TECHS: ReadonlySet<number> = new Set([1, 3, 8]);
export const PERFORMANCE_VELOCITY = 90;
/** Part 2 tone → programs for [body channel 11, effects channel 12], bank (CC0) 0. MIDI audition only; the guitar file is unaffected. */
export const PART2_PROGRAMS: Readonly<Record<string, readonly [number, number]>> = { GA010: [54, 100], KA000: [65, 109] };
export function part2ProgramMessages(tone: string): number[][] {
  const programs = PART2_PROGRAMS[tone];
  if (!programs) return [];
  return [CHANNELS.part2Open, CHANNELS.part2Other].flatMap((channel, i) => [[0xB0 | channel, 0, 0], [0xC0 | channel, programs[i]!]]);
}
export type RouteContext = { bass: boolean; chord: readonly number[]; partType?: { part1: 'fret' | 'key'; part2: 'fret' | 'key' }; part2Tones?: Record<PartPattern, string>; performanceVelocity?: number };
export type MidiNote = { channel: number; note: number; velocity: number; delayMs: number; jitter: boolean; string?: number };
const velocity = (n: number) => Math.max(1, Math.min(127, Math.round(n)));
/** AG02 performance weighting; every sounding open string gets its own random draw. */
export function auditionVelocity(written: number, performance = PERFORMANCE_VELOCITY, random = Math.random) {
  return velocity((written + Math.floor(random() * 21) - 10) * (0.8 + Math.max(0, Math.min(127, performance)) / 127 * 0.3));
}
/** Internal/chord order is string 1→6 (channel 0→5). Equal-distance ties prefer bass strings. */
export function nearestString(wanted: number, chord: readonly number[]): number | null {
  const available = [0, 1, 2, 3, 4, 5].filter(i => (chord[i] ?? MUTE) !== MUTE);
  available.sort((a, b) => Math.abs(a - wanted) - Math.abs(b - wanted) || b - a);
  return available[0] ?? null;
}
export function strumStrings(chord: readonly number[], up: boolean, performance = PERFORMANCE_VELOCITY, random = Math.random): number[] {
  const all = (up ? [0, 1, 2, 3, 4, 5] : [5, 4, 3, 2, 1, 0]).filter(i => (chord[i] ?? MUTE) !== MUTE);
  const n = all.length;
  if (n <= 3 || performance > 102 || (n === 4 && performance > 72)) return all;
  const short = performance <= 72 ? (n === 4 || n === 5 ? 3 : 4) : n - 1;
  return all.slice(0, random() < 0.8 ? short : short + 1);
}
/** Open techniques are expanded for BOTH voices before choosing the physical output channel. */
export function routeEvent(track: TrackId, ev: RhythmEvent, ctx: RouteContext, random = Math.random): MidiNote[] {
  const base = (ev.gap ?? 0) * ARP_GAP_MS + ((ev.gap ?? 0) > 0 ? (random() * 2 - 1) * ARP_JITTER_MS : 0);
  const plain = (channel: number): MidiNote[] => [{ channel, note: ev.note, velocity: ev.velocity, delayMs: base, jitter: false }];
  if (track === 'rhythm') return ev.voice === 'drum' ? plain(9) : ev.voice === 'bass' && ctx.bass ? plain(10) : [];
  if (ev.note === 10) return plain(track === 'part1' ? 15 : 12);
  if (!OPEN_TECHS.has(ev.note)) return plain(track === 'part1' ? 14 : 12);
  const performance = ctx.performanceVelocity ?? PERFORMANCE_VELOCITY;
  const up = ev.note === 2, sweep = ev.note === 0 || ev.note === 2;
  const wanted = 5 - STRING_NOTES.indexOf(ev.note as typeof STRING_NOTES[number]);
  const nearest = sweep ? null : nearestString(wanted, ctx.chord);
  const strings = sweep ? strumStrings(ctx.chord, up, performance, random) : nearest === null ? [] : [nearest];
  const span = sweep && strings.length > 1 ? 30 + random() * 30 : 0;
  return strings.map((string, i) => ({
    channel: track === 'part2' ? 11 : ctx.partType?.part1 === 'key' ? 7 : string,
    note: ctx.chord[string]!, velocity: auditionVelocity(ev.velocity, performance, random),
    delayMs: base + (strings.length > 1 ? i * span / (strings.length - 1) : 0), jitter: false, string,
  }));
}
export type ControlEvent = { tick: number; controller: number; value: number };
export function controlChannels(track: TrackId, ctx: RouteContext): number[] {
  return track === 'rhythm' ? [9, 10] : track === 'part2' ? [11] : ctx.partType?.part1 === 'key' ? [7] : [0, 1, 2, 3, 4, 5];
}
/** `chord` overrides the audition chord for one segment: its open strings, and the note tapped on channel 15 when it changes. */
export type Segment = { section: SectionId; steps: number; events: { track: TrackId; ev: RhythmEvent; pattern?: PartPattern }[]; controls?: { track: TrackId; ev: ControlEvent }[]; chord?: { strings: number[]; tap: number | null } };
type Send = (data: number[], timestamp: number) => void;
export type PlayOptions = {
  source: () => Segment[]; loop: boolean; bpm: number | (() => number); send: Send; context: RouteContext | (() => RouteContext); chordNote: number | null;
  onStep: (section: SectionId, step: number) => void; onEnd: () => void;
};
type Clock = { now: () => number; repeat: (run: () => void) => ReturnType<typeof setInterval>; cancel: (id: ReturnType<typeof setInterval>) => void };
type Held = { channel: number; note: number; token: number };
const prepare = (segments: Segment[]) => segments.filter(s => s.steps > 0).map(s => ({ ...s, events: [...s.events].sort((a, b) => a.ev.tick - b.ev.tick) }));

export class CreationPlayer {
  private timer: ReturnType<typeof setInterval> | null = null;
  private send: Send | null = null;
  private options: PlayOptions | null = null;
  private queue: { time: number; run: (time: number) => void }[] = [];
  private strings = new Map<string, Held>();
  private normal = new Map<string, Held>();
  private used = new Set<number>();
  private generation = { part1: 0, part2: 0 };
  private token = 0;
  private chord = '';
  private part2Tone = '';
  constructor(private clock: Clock = { now: () => performance.now(), repeat: run => setInterval(run, 10), cancel: id => clearInterval(id) }) {}
  get playing() { return this.timer !== null; }
  private context() { const c = this.options!.context; return typeof c === 'function' ? c() : c; }
  private emit(data: number[], time: number) { this.send?.(data, time); this.used.add(data[0]! & 15); }
  private add(time: number, run: (time: number) => void) { this.queue.push({ time, run }); }
  /** Both part 2 channels change tone together, just before the first note of the pattern that uses it. */
  private selectPart2(tone: string, time: number) {
    if (tone === this.part2Tone) return;
    const messages = part2ProgramMessages(tone);
    if (!messages.length) return;
    this.part2Tone = tone;
    for (const data of messages) this.send?.(data, time);
  }
  /** Clear only a voice's open strings; keep effect/mute/bass/drum duration releases intact. */
  private clearStrings(time: number, part?: 'part1' | 'part2') {
    for (const p of part ? [part] : ['part1', 'part2'] as const) this.generation[p]++;
    for (const [key, held] of this.strings) if (!part || key.startsWith(`${part}:`)) {
      this.emit([0x80 | held.channel, held.note, 0], time); this.strings.delete(key);
    }
  }
  /** Called on the same user click that changes the audition chord; also checked each clock turn. */
  refreshContext() {
    if (!this.options) return;
    const ctx = this.context(), signature = JSON.stringify([ctx.chord, ctx.partType]);
    if (signature !== this.chord) { this.clearStrings(this.clock.now()); this.chord = signature; }
  }
  private attack(n: MidiNote, track: TrackId, durationMs: number, time: number) {
    const key = n.string === undefined ? `${n.channel}:${n.note}` : `${track}:${n.string}`;
    const map = n.string === undefined ? this.normal : this.strings;
    const old = map.get(key);
    if (old) this.emit([0x80 | old.channel, old.note, 0], time);
    const held = { channel: n.channel, note: n.note, token: ++this.token };
    map.set(key, held); this.emit([0x90 | n.channel, n.note, n.velocity], time);
    // Open strings IGNORE written note-offs, including when several strings share channel 7 or 11.
    if (n.string === undefined) this.add(time + durationMs, t => {
      if (map.get(key)?.token !== held.token) return;
      this.emit([0x80 | held.channel, held.note, 0], t); map.delete(key);
    });
  }
  private releaseMute(time: number) {
    for (const ch of [CHANNELS.part1Mute, CHANNELS.part2Other]) this.send?.([0x80 | ch, MUTE_NOTE, 0], time);
  }
  start(o: PlayOptions) {
    this.stop();
    let segments = prepare(o.source());
    if (!segments.length) { o.onEnd(); return; }
    this.send = o.send; this.options = o; this.part2Tone = '';
    this.chord = JSON.stringify([this.context().chord, this.context().partType]);
    // A mute left pressed by an interrupted session would silence a pattern that has no mute of its own.
    this.releaseMute(this.clock.now());
    const tempo = () => Math.max(1, typeof o.bpm === 'function' ? o.bpm() : o.bpm);
    let tickMs = 60000 / tempo() / PPQ;
    let segStart = this.clock.now() + 60, index = 0, cursor = 0, controlCursor = 0, lastStep = -1, endAt: number | null = null;
    const tap = (note: number, at: number) => this.add(at, t => this.attack({ channel: 15, note, velocity: 100, delayMs: 0, jitter: false }, 'part1', PPQ / 8 * tickMs, t));
    const firstChord = segments[0]!.chord;
    let chordStrings = firstChord ? JSON.stringify(firstChord.strings) : '';
    const firstTap = firstChord ? firstChord.tap : o.chordNote;
    if (firstTap !== null) tap(firstTap, segStart - 40);
    const run = () => {
      this.refreshContext();
      const now = this.clock.now();
      // A tempo change keeps the position in the bar and only changes the speed from here on.
      const nextTick = 60000 / tempo() / PPQ;
      if (nextTick !== tickMs) { if (segStart < now) segStart = now - (now - segStart) * nextTick / tickMs; tickMs = nextTick; }
      while (endAt === null) {
        const seg = segments[index]!, end = segStart + seg.steps * STEP_TICKS * tickMs;
        // Only prepare due source events: no MIDI messages are queued into a hardware port's future.
        while (cursor < seg.events.length) {
          const { track, ev, pattern } = seg.events[cursor]!, at = segStart + ev.tick * tickMs;
          if (at > now) break;
          cursor++;
          this.add(at, t => {
            if (track !== 'rhythm' && CLEAR_TECHS.has(ev.note)) this.clearStrings(t, track);
            const epoch = track === 'rhythm' ? 0 : this.generation[track];
            const context = seg.chord ? { ...this.context(), chord: seg.chord.strings } : this.context();
            if (track === 'part2' && pattern && context.part2Tones) this.selectPart2(context.part2Tones[pattern], t);
            for (const n of routeEvent(track, ev, context)) this.add(t + n.delayMs, time => {
              if (n.string !== undefined && track !== 'rhythm' && this.generation[track] !== epoch) return;
              this.attack(n, track, Math.max(1, ev.duration * tickMs), time);
            });
          });
        }
        const controls = [...(seg.controls ?? [])].sort((a, b) => a.ev.tick - b.ev.tick);
        while (controlCursor < controls.length) {
          const { track, ev } = controls[controlCursor]!, at = segStart + ev.tick * tickMs;
          if (at > now) break;
          controlCursor++;
          this.add(at, t => { for (const ch of controlChannels(track, this.context())) this.emit([0xB0 | ch, ev.controller, ev.value], t); });
        }
        if (end > now) break;
        segStart = end; cursor = 0; controlCursor = 0; lastStep = -1;
        if (++index >= segments.length) {
          const again = o.loop ? prepare(o.source()) : [];
          if (again.length) { segments = again; index = 0; } else { endAt = end; break; }
        }
        // A new chord releases the strings still ringing from the previous one, then is announced on channel 15.
        const chord = segments[index]!.chord;
        if (chord && JSON.stringify(chord.strings) !== chordStrings) {
          chordStrings = JSON.stringify(chord.strings);
          this.add(segStart, t => this.clearStrings(t));
          if (chord.tap !== null) tap(chord.tap, segStart);
        }
      }
      // Merge note-offs, delayed strings and controls by musical time (not by which source was scanned first).
      while (true) {
        this.queue.sort((a, b) => a.time - b.time);
        const next = this.queue[0];
        if (!next || next.time > now) break;
        this.queue.shift(); next.run(next.time);
      }
      if (endAt !== null) { if (now >= endAt) { this.stop(); o.onEnd(); } return; }
      const seg = segments[index]!, step = Math.floor((now - segStart) / (STEP_TICKS * tickMs));
      if (step !== lastStep && step >= 0 && step < seg.steps) { lastStep = step; o.onStep(seg.section, step); }
    };
    this.timer = this.clock.repeat(run); run();
  }
  stop() {
    if (this.timer !== null) { this.clock.cancel(this.timer); this.timer = null; }
    const now = this.clock.now();
    this.queue = []; this.clearStrings(now);
    for (const h of this.normal.values()) this.emit([0x80 | h.channel, h.note, 0], now);
    // Sent whether or not the mute is still tracked as held: the guitar must never stay in its muted tone.
    this.releaseMute(now);
    for (const ch of this.used) for (const cc of [64, 123]) this.send?.([0xB0 | ch, cc, 0], now);
    this.normal.clear(); this.used.clear(); this.send = null; this.options = null;
  }
}
