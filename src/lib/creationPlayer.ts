/**
 * Audition of a creation draft over MIDI OUT. Routing follows the guitar's voices (all channels zero-based):
 * drums 9, bass 10, part 2 open techniques 11 / other techniques 12, part 1 other techniques 14 and its strums and
 * picks spread over the string channels 0–5 with the pitches of the auditioned chord. Nothing here touches the serial port.
 */
import { MUTE } from './chords';
import { STRING_NOTES, type SectionId, type TrackId } from './creation';
import { ARP_GAP_MS, ARP_JITTER_MS, PPQ, PREVIEW_CHORD, STEP_TICKS, type RhythmEvent } from './creationRhythm';

export const CHANNELS = { drum: 9, bass: 10, part2Open: 11, part2Other: 12, part1Other: 14 } as const;
/** Open strums and string picks: the techniques that sound the chord itself. */
const OPEN_TECHS: ReadonlySet<number> = new Set([0, 2, 4, 5, 7, 9, 11, 12]);
export type RouteContext = { bass: boolean; chord: readonly number[] };
/** `delayMs` is counted from the event's own time; `jitter` marks rolled strings that playback humanises. */
export type MidiNote = { channel: number; note: number; velocity: number; delayMs: number; jitter: boolean };

/** Where one editor note goes. `chord` holds the absolute pitch of strings 1 → 6 (0x7F = string not played). */
export function routeEvent(track: TrackId, ev: RhythmEvent, ctx: RouteContext): MidiNote[] {
  const delayMs = (ev.gap ?? 0) * ARP_GAP_MS, jitter = (ev.gap ?? 0) > 0;
  const plain = (channel: number): MidiNote[] => [{ channel, note: ev.note, velocity: ev.velocity, delayMs, jitter }];
  if (track === 'rhythm') return ev.voice === 'drum' ? plain(CHANNELS.drum) : ev.voice === 'bass' && ctx.bass ? plain(CHANNELS.bass) : [];
  if (track === 'part2') return plain(OPEN_TECHS.has(ev.note) ? CHANNELS.part2Open : CHANNELS.part2Other);
  if (!OPEN_TECHS.has(ev.note)) return plain(CHANNELS.part1Other);
  const string = (channel: number, k: number): MidiNote | null => { const pitch = ctx.chord[channel] ?? MUTE; return pitch === MUTE ? null : { channel, note: pitch, velocity: ev.velocity, delayMs: delayMs + k * ARP_GAP_MS, jitter: jitter || k > 0 }; };
  if (ev.note === 0 || ev.note === 2) {
    // A down strum runs string 6 → 1, an up strum 1 → 6; only strings the chord plays sound.
    const order = ev.note === 0 ? [5, 4, 3, 2, 1, 0] : [0, 1, 2, 3, 4, 5];
    return order.filter(ch => (ctx.chord[ch] ?? MUTE) !== MUTE).map((ch, k) => string(ch, k)).filter((n): n is MidiNote => n !== null);
  }
  const k = STRING_NOTES.indexOf(ev.note as typeof STRING_NOTES[number]);
  const one = string(5 - k, 0);
  return one ? [one] : [];
}

export type Segment = { section: SectionId; steps: number; events: { track: TrackId; ev: RhythmEvent }[] };
type Send = (data: number[], timestamp: number) => void;
export type PlayOptions = {
  /** Read at the start and again at every loop restart, so edits made while playing are heard on the next pass. */
  source: () => Segment[]; loop: boolean; bpm: number; send: Send; context: RouteContext; chordNote: number | null;
  onStep: (section: SectionId, step: number) => void; onEnd: () => void;
};
const LOOKAHEAD_MS = 40, TICK_MS = 10;
const prepare = (segments: Segment[]) => segments.filter(s => s.steps > 0).map(s => ({ ...s, events: [...s.events].sort((a, b) => a.ev.tick - b.ev.tick) }));

export class CreationPlayer {
  private timer: ReturnType<typeof setInterval> | null = null;
  private offs: { time: number; channel: number; note: number }[] = [];
  private used = new Set<number>();
  private send: Send | null = null;
  get playing() { return this.timer !== null; }

  start(o: PlayOptions) {
    this.stop();
    let segments = prepare(o.source());
    if (!segments.length) { o.onEnd(); return; }
    const tickMs = 60000 / Math.max(1, o.bpm) / PPQ, noteLen = (ticks: number) => Math.max(1, ticks * tickMs);
    this.send = o.send;
    let segStart = performance.now() + 60, index = 0, cursor = 0, lastStep = -1, endAt: number | null = null;
    if (o.chordNote !== null) {
      // Tell the guitar which chord is held: a short tap, as the reference editor does.
      o.send([0x90 | PREVIEW_CHORD.channel, o.chordNote, PREVIEW_CHORD.velocity], segStart - 40);
      this.offs.push({ time: segStart - 40 + noteLen(PPQ / 8), channel: PREVIEW_CHORD.channel, note: o.chordNote });
      this.used.add(PREVIEW_CHORD.channel);
    }
    const run = () => {
      const now = performance.now(), horizon = now + LOOKAHEAD_MS;
      while (endAt === null) {
        const seg = segments[index]!, end = segStart + seg.steps * STEP_TICKS * tickMs;
        while (cursor < seg.events.length) {
          const { track, ev } = seg.events[cursor]!, at = segStart + ev.tick * tickMs;
          if (at > horizon) break;
          cursor++;
          for (const n of routeEvent(track, ev, o.context)) {
            const time = at + n.delayMs + (n.jitter ? (Math.random() * 2 - 1) * ARP_JITTER_MS : 0);
            o.send([0x90 | n.channel, n.note, n.velocity], time);
            this.offs.push({ time: time + noteLen(ev.duration), channel: n.channel, note: n.note });
            this.used.add(n.channel);
          }
        }
        if (cursor < seg.events.length || end > horizon) break;
        segStart = end; cursor = 0; lastStep = -1;
        if (++index < segments.length) continue;
        const again = o.loop ? prepare(o.source()) : [];
        if (again.length) { segments = again; index = 0; } else { endAt = end; }
      }
      this.flush(horizon);
      if (endAt !== null) { if (now >= endAt) { this.stop(); o.onEnd(); } return; }
      const seg = segments[index]!, step = Math.floor((now - segStart) / (STEP_TICKS * tickMs));
      if (step !== lastStep && step >= 0 && step < seg.steps) { lastStep = step; o.onStep(seg.section, step); }
    };
    this.timer = setInterval(run, TICK_MS);
    run();
  }
  private flush(horizon: number) {
    const due = this.offs.filter(x => x.time <= horizon);
    if (!due.length) return;
    this.offs = this.offs.filter(x => x.time > horizon);
    for (const x of due) this.send?.([0x80 | x.channel, x.note, 0], x.time);
  }
  /** Release every sounding note now and silence the channels that were used (note-offs, then CC64 and CC123; never CC120). */
  stop() {
    if (this.timer !== null) { clearInterval(this.timer); this.timer = null; }
    const now = performance.now();
    for (const x of this.offs) this.send?.([0x80 | x.channel, x.note, 0], now);
    for (const ch of this.used) for (const cc of [64, 123]) this.send?.([0xB0 | ch, cc, 0], now);
    this.offs = []; this.used.clear(); this.send = null;
  }
}
