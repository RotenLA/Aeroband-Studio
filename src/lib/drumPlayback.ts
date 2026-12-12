/** Beat-domain drum arranger for vinyl discs; beats are quarter notes, independent of UI language. */
export type SectionKey = 'introA' | 'introB' | 'verse' | 'chorus' | 'fill' | 'outro';
export type DiscSection = { beats: number; notes: [number, number, number][]; src?: string };
export type DrumDisc = { name: string; bpm: number; ts: [number, number]; sections: Record<SectionKey, DiscSection> };
export type DrumEvent = { beat: number; note: number; velocity: number };
export const DRUM_CHANNEL = 9; // MIDI channel 10, zero-based
export const PPQ = 480;
export function drumMessage(note: number, velocity: number, on: boolean): number[] {
  if (!Number.isInteger(note) || note < 35 || note > 81 || !Number.isInteger(velocity) || velocity < 0 || velocity > 127) throw new Error('Invalid GM drum message');
  return [on ? 0x99 : 0x89, note, velocity];
}
export const barBeats = (ts: [number, number]) => ts[0] * 4 / ts[1];
type Next = 'loop' | 'stop' | SectionKey;
type Seg = { key: SectionKey; start: number; from: number; end: number; then: Next };
const EPS = 1e-6;
/** Section scheduler implementing the splice rules: INTRO finishes before a new section, FILL lands on the bar line, OUTRO starts on the next beat. */
export class DrumTransport {
  readonly bar: number;
  cursor = 0; done = false;
  private seg: Seg; private queued: Seg | null = null;
  constructor(readonly disc: DrumDisc, readonly preview: boolean) {
    this.bar = barBeats(disc.ts);
    this.seg = preview ? { key: 'verse', start: 0, from: 0, end: 3 * this.bar, then: 'outro' } : this.make('introA', 0, 'verse');
  }
  private make(key: SectionKey, start: number, then?: Next): Seg {
    return { key, start, from: 0, end: start + this.disc.sections[key].beats, then: then ?? (key === 'outro' ? 'stop' : key === 'verse' || key === 'chorus' ? 'loop' : 'verse') };
  }
  get section(): SectionKey | null { return this.done ? null : this.seg.key; }
  /** Beat from which a splice may begin: next whole beat not yet scheduled. */
  private nextBeat(beat: number) { return Math.ceil(Math.max(beat, this.cursor) - EPS); }
  stop(beat: number) {
    if (this.done || this.seg.key === 'outro' || this.queued?.key === 'outro') return;
    const at = this.nextBeat(beat);
    this.seg.end = Math.min(this.seg.end, at); this.queued = this.make('outro', at);
  }
  /** Pedal section request (verse/chorus): same section → FILL then back; other section → FILL then target. */
  section_(target: 'verse' | 'chorus', beat: number) {
    if (this.done || this.seg.key === 'outro' || this.queued?.key === 'outro') return;
    if (this.seg.key === 'introA' || this.seg.key === 'introB' || this.seg.key === 'fill') { this.seg.then = target; this.queued = null; return; }
    const at = this.nextBeat(beat), pos = ((at - this.seg.start) % this.bar + this.bar) % this.bar, start = at - pos;
    this.seg.end = at;
    this.queued = { key: 'fill', start, from: pos, end: start + this.bar, then: target };
  }
  private advance() {
    const s = this.seg;
    if (this.queued) { this.seg = this.queued; this.queued = null; return; }
    if (s.then === 'stop') { this.done = true; return; }
    this.seg = this.make(s.then === 'loop' ? s.key : s.then, s.end);
  }
  /** Emit every note in [cursor, to). */
  render(to: number): DrumEvent[] {
    const out: DrumEvent[] = [];
    while (!this.done && this.cursor < to - EPS) {
      const s = this.seg, until = Math.min(s.end, to), sec = this.disc.sections[s.key];
      for (const [tick, note, velocity] of sec.notes) {
        const local = tick / PPQ, beat = s.start + local;
        if (local >= s.from - EPS && beat >= this.cursor - EPS && beat < until - EPS) out.push({ beat, note, velocity });
      }
      this.cursor = until;
      if (this.cursor >= s.end - EPS) this.advance();
    }
    return out.sort((a, b) => a.beat - b.beat);
  }
}
