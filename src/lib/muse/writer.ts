// Minimal Standard MIDI File (format 0) writer.

export interface NoteEvent {
  pitch: number;
  start: number; // ticks
  duration: number; // ticks
  velocity: number;
}

export interface PedalEvent {
  tick: number;
  value: number; // 0-127 (CC64)
}

export interface MarkerEvent {
  tick: number;
  text: string; // ASCII marker name, e.g. MARK_MAIN
}

export interface Phrase {
  notes: NoteEvent[];
  pedals: PedalEvent[];
  markers?: MarkerEvent[];
  kind?: "piano" | "drum" | "bass" | "guitar";
  bpm: number;
  bars: number;
  ppq: number;
  num: number;
  den: number;
  lengthTicks: number;
}

interface RawEvent {
  tick: number;
  order: number; // tie-break: note-off & pedal-up before note-on
  bytes: number[];
}

function writeVarLen(value: number): number[] {
  const bytes: number[] = [];
  let buffer = value & 0x7f;
  let v = value >> 7;
  while (v > 0) {
    buffer <<= 8;
    buffer |= (v & 0x7f) | 0x80;
    v >>= 7;
  }
  for (;;) {
    bytes.push(buffer & 0xff);
    if (buffer & 0x80) buffer >>= 8;
    else break;
  }
  return bytes;
}

function str(s: string): number[] {
  return Array.from(s, (c) => c.charCodeAt(0) & 0xff);
}

function u32(n: number): number[] {
  return [(n >> 24) & 0xff, (n >> 16) & 0xff, (n >> 8) & 0xff, n & 0xff];
}

function u16(n: number): number[] {
  return [(n >> 8) & 0xff, n & 0xff];
}

function denToPow(den: number): number {
  return Math.round(Math.log2(den));
}

function trackNameOf(phrase: Phrase): string {
  return phrase.kind === "drum"
    ? "DRUM"
    : phrase.kind === "bass"
      ? "BASS"
      : phrase.kind === "guitar"
        ? "GUITAR"
        : "PIANO";
}

/** Build one MTrk chunk body (without the MTrk header) for a phrase. */
function buildTrackBytes(phrase: Phrase, channel: number, withMeta: boolean): number[] {
  const events: RawEvent[] = [];


  for (const n of phrase.notes) {
    const vel = Math.max(1, Math.min(127, Math.round(n.velocity)));
    const pitch = Math.max(0, Math.min(127, Math.round(n.pitch)));
    events.push({
      tick: Math.max(0, Math.round(n.start)),
      order: 2,
      bytes: [0x90 | channel, pitch, vel],
    });
    events.push({
      tick: Math.max(1, Math.round(n.start + n.duration)),
      order: 0,
      bytes: [0x80 | channel, pitch, 0x40],
    });
  }

  for (const p of phrase.pedals) {
    events.push({
      tick: Math.max(0, Math.round(p.tick)),
      order: p.value >= 64 ? 1 : 0,
      bytes: [0xb0 | channel, 64, Math.max(0, Math.min(127, Math.round(p.value)))],
    });
  }

  for (const m of phrase.markers ?? []) {
    const text = str(m.text);
    events.push({
      tick: Math.max(0, Math.round(m.tick)),
      order: -1, // markers land before anything else on the same tick
      bytes: [0xff, 0x06, ...writeVarLen(text.length), ...text],
    });
  }



  events.sort((a, b) => a.tick - b.tick || a.order - b.order);

  const track: number[] = [];

  // track name (FF 03)
  const nameBytes = str(trackNameOf(phrase));
  track.push(...writeVarLen(0), 0xff, 0x03, ...writeVarLen(nameBytes.length), ...nameBytes);

  if (withMeta) {
    // tempo
    const usPerQuarter = Math.round(60000000 / phrase.bpm);
    track.push(
      ...writeVarLen(0),
      0xff,
      0x51,
      0x03,
      (usPerQuarter >> 16) & 0xff,
      (usPerQuarter >> 8) & 0xff,
      usPerQuarter & 0xff,
    );
    // time signature (metronome click: 24 for x/4, 36 for compound x/8)
    const clocks = phrase.den === 8 ? 36 : 24;
    track.push(
      ...writeVarLen(0),
      0xff,
      0x58,
      0x04,
      phrase.num,
      denToPow(phrase.den),
      clocks,
      8,
    );
    // key signature: C major
    track.push(...writeVarLen(0), 0xff, 0x59, 0x02, 0x00, 0x00);
  }
  // reset sustain pedal
  track.push(...writeVarLen(0), 0xb0 | channel, 64, 0);

  let last = 0;
  for (const ev of events) {
    track.push(...writeVarLen(ev.tick - last), ...ev.bytes);
    last = ev.tick;
  }

  // track ends on the bar line. Parts that write their own pedalling keep the
  // pedal down across the loop point (after-note pedalling), so only add the
  // safety release when this track has no pedal events of its own.
  const endTick = Math.max(last, phrase.lengthTicks);
  if (!phrase.pedals.length) {
    track.push(...writeVarLen(Math.max(0, endTick - last)), 0xb0 | channel, 64, 0);
  } else if (endTick > last) {
    track.push(...writeVarLen(endTick - last), 0xff, 0x01, 0x00);
  }
  track.push(...writeVarLen(0), 0xff, 0x2f, 0x00);

  return track;
}

function assemble(tracks: number[][], format: number, ppq: number): Uint8Array {
  const bytes: number[] = [
    ...str("MThd"),
    ...u32(6),
    ...u16(format),
    ...u16(tracks.length),
    ...u16(ppq),
  ];
  for (const t of tracks) bytes.push(...str("MTrk"), ...u32(t.length), ...t);
  return new Uint8Array(bytes);
}

/** Single-track (format 0) file. */
export function phraseToMidiBytes(phrase: Phrase, channel = 0): Uint8Array {
  return assemble([buildTrackBytes(phrase, channel, true)], 0, phrase.ppq);
}

export interface TrackSpec {
  phrase: Phrase;
  channel: number; // 0-based channel index
}

/** Multi-track (format 1) file. The first track carries the tempo/meter meta. */
export function phrasesToMidiBytes(tracks: TrackSpec[]): Uint8Array {
  const first = tracks[0]!;
  const bodies = tracks.map((t, i) => buildTrackBytes(t.phrase, t.channel, i === 0));
  return assemble(bodies, 1, first.phrase.ppq);
}

