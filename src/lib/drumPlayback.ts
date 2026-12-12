/** Quarter-note timeline, with meter-denominator beats for splice boundaries. */
export type LoopKey = 'verse' | 'chorus' | 'bridge';
export type SectionKey = 'introA' | 'introB' | LoopKey | 'fill' | 'outro';
export type DiscSection = { beats: number; notes: [number, number, number][]; src?: string };
export type AccompanimentTrack = { channel: number; sections: Record<SectionKey, DiscSection> };
export type DrumDisc = { name: string; bpm: number; ts: [number, number]; sections: Record<SectionKey, DiscSection>; tracks?: AccompanimentTrack[] };
export type DrumEvent = { beat: number; note: number; velocity: number; channel?: number };
export const DRUM_CHANNEL = 9;
export const PPQ = 480;
export function drumMessage(note: number, velocity: number, on: boolean): number[] {
  if (!Number.isInteger(note) || note < 35 || note > 81 || !Number.isInteger(velocity) || velocity < 0 || velocity > 127) throw new Error('Invalid GM drum message');
  return [on ? 0x99 : 0x89, note, velocity];
}
export const barBeats = (ts: [number, number]) => ts[0] * 4 / ts[1];
const EPS = 1e-7;
type Seg = { key: SectionKey; start: number; from: number; end: number; then: SectionKey | 'stop' };
const loopKey = (k: SectionKey): k is LoopKey => k === 'verse' || k === 'chorus' || k === 'bridge';
export class DrumTransport {
  readonly bar: number;
  readonly unit: number;
  cursor = 0;
  done = false;
  private seg: Seg;
  private queued: Seg | null = null;
  private paused = false;
  private returnTo: LoopKey = 'verse';
  private phaseOrigin: number;
  private breakEvents: DrumEvent[] = [];
  constructor(readonly disc: DrumDisc, readonly preview: boolean, initial: SectionKey = 'introA') {
    this.bar = barBeats(disc.ts); this.unit = 4 / disc.ts[1];
    this.phaseOrigin = initial === 'introB' && disc.sections.introB.beats < this.bar ? -this.bar / 2 : 0;
    this.seg = preview ? { key: 'verse', start: 0, from: 0, end: 3 * this.bar, then: 'outro' } : this.make(initial, 0);
  }
  private make(key: SectionKey, start: number): Seg {
    return { key, start, from: 0, end: start + this.disc.sections[key].beats, then: key === 'outro' ? 'stop' : loopKey(key) ? key : 'verse' };
  }
  get section(): SectionKey | 'break' | null { return this.done ? null : this.paused ? 'break' : this.seg.key; }
  get outroLocked() { return !this.done && (this.seg.key === 'outro' || this.queued?.key === 'outro'); }
  private splice(key: 'fill' | 'outro', beat: number, then: LoopKey = 'verse') {
    const now = Math.max(beat, this.cursor);
    const at = this.phaseOrigin + Math.ceil((now - this.phaseOrigin) / this.unit - EPS) * this.unit;
    const pos = ((at - this.phaseOrigin) % this.bar + this.bar) % this.bar;
    const next: Seg = { key, start: at - pos, from: pos, end: at - pos + this.disc.sections[key].beats, then: key === 'outro' ? 'stop' : then };
    this.breakEvents = [];
    this.seg.end = at; this.queued = next;
  }
  stop(beat: number) { if (!this.done && !this.outroLocked) this.splice('outro', beat); }
  section_(target: LoopKey, beat: number) {
    if (this.done || this.outroLocked) return;
    if (this.paused) { this.resume(target, beat); return; }
    if (this.seg.key === 'introA' || this.seg.key === 'introB' || this.seg.key === 'fill' || this.queued?.key === 'fill') {
      if (this.queued) this.queued.then = target; else this.seg.then = target;
      return;
    }
    this.splice('fill', beat, target);
  }
  private resume(target: LoopKey, beat: number) {
    const at = Math.max(beat, this.cursor);
    this.paused = false; this.breakEvents = []; this.queued = null;
    this.phaseOrigin = at; this.seg = this.make('fill', at); this.seg.then = target;
  }
  break_(beat: number) {
    if (this.done || this.outroLocked) return;
    if (this.paused) { this.resume(this.returnTo, beat); return; }
    this.returnTo = loopKey(this.seg.key) ? this.seg.key : this.queued && loopKey(this.queued.then as SectionKey) ? this.queued.then as LoopKey : loopKey(this.seg.then as SectionKey) ? this.seg.then as LoopKey : 'verse';
    const at = Math.max(beat, this.cursor);
    this.paused = true; this.queued = null;
    this.breakEvents = [{ beat: at, note: 36, velocity: 100 }, { beat: at, note: 46, velocity: 100 }, { beat: at + .5, note: 44, velocity: 100 }];
  }
  private advance() {
    if (this.queued) { this.seg = this.queued; this.queued = null; return; }
    if (this.seg.then === 'stop') { this.done = true; return; }
    this.seg = this.make(this.seg.then, this.seg.end);
  }
  render(to: number): DrumEvent[] {
    const out: DrumEvent[] = [];
    if (this.paused) {
      for (const e of this.breakEvents) if (e.beat >= this.cursor - EPS && e.beat < to - EPS) out.push(e);
      this.breakEvents = this.breakEvents.filter(e => e.beat >= to - EPS);
      if (this.queued && to >= this.seg.end) { this.cursor = this.seg.end; this.paused = false; this.advance(); return [...out, ...this.render(to)]; }
      this.cursor = Math.max(this.cursor, to); return out;
    }
    while (!this.done && this.cursor < to - EPS) {
      const s = this.seg, until = Math.min(s.end, to);
      const tracks = this.disc.tracks ?? [{ channel: DRUM_CHANNEL, sections: this.disc.sections }];
      for (const track of tracks) {
        const notes = track.sections[s.key].notes;
        // Binary search skips consumed notes; no per-tick full-section scans.
        const localFrom = Math.max(s.from, this.cursor - s.start) * PPQ;
        let lo = 0, hi = notes.length;
        while (lo < hi) { const mid = (lo + hi) >>> 1; if ((notes[mid]?.[0] ?? Infinity) < localFrom - EPS) lo = mid + 1; else hi = mid; }
        for (let i = lo; i < notes.length; i++) {
          const n = notes[i]; if (!n) continue;
          const beat = s.start + n[0] / PPQ; if (beat >= until - EPS) break;
          out.push({ beat, note: n[1], velocity: n[2], channel: track.channel });
        }
      }
      this.cursor = until;
      if (this.cursor >= s.end - EPS) this.advance();
    }
    return out.sort((a, b) => a.beat - b.beat);
  }
}
