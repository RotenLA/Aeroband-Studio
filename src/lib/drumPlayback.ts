/** Quarter-note timeline, with meter-denominator beats for splice boundaries. */
export type LoopKey = 'verse' | 'chorus' | 'bridge';
export type SectionKey = 'introA' | 'introB' | LoopKey | 'fill' | 'outro';
export type DiscSection = { beats: number; notes: [number, number, number, number?, number?, number?][]; src?: string };
export type AccompanimentTrack = { channel: number; sections: Record<SectionKey, DiscSection> };
export type DrumDisc = { name: string; bpm: number; ts: [number, number]; sections: Record<SectionKey, DiscSection>; tracks?: AccompanimentTrack[] };
export type DrumEvent = { beat: number; note: number; velocity: number; channel?: number; fixed?: boolean; duration?: number; anchor?: number; position?: number };
/** Break hit velocities: kick, open hat, foot hat. */
export const BREAK_VELOCITY = { kick: 90, open: 70, foot: 50 } as const;
export const DRUM_CHANNEL = 9;
export const PPQ = 480;
export function drumMessage(note: number, velocity: number, on: boolean): number[] {
  if (!Number.isInteger(note) || note < 35 || note > 81 || !Number.isInteger(velocity) || velocity < 0 || velocity > 127) throw new Error('Invalid GM drum message');
  return [on ? 0x99 : 0x89, note, velocity];
}
export const barBeats = (ts: [number, number]) => ts[0] * 4 / ts[1];
const EPS = 1e-7;
type Seg = { key: SectionKey; start: number; from: number; end: number; then: SectionKey | 'stop'; d: DrumDisc };
const loopKey = (k: SectionKey): k is LoopKey => k === 'verse' || k === 'chorus' || k === 'bridge';
export class DrumTransport {
  bar: number;
  unit: number;
  /** Disc for segments made from now on; pending swaps apply at the next segment boundary. */
  disc: DrumDisc;
  private pending: DrumDisc | null = null;
  cursor = 0;
  done = false;
  private seg: Seg;
  private queued: Seg | null = null;
  private paused = false;
  private returnTo: LoopKey = 'verse';
  private phaseOrigin: number;
  get musicalOrigin() { return this.phaseOrigin; }
  private breakEvents: DrumEvent[] = [];
  private breakAt: number | null = null;
  constructor(disc: DrumDisc, readonly preview: boolean, initial: SectionKey = 'introA') {
    this.disc = disc; this.bar = barBeats(disc.ts); this.unit = 4 / disc.ts[1];
    this.phaseOrigin = initial === 'introB' && disc.sections.introB.beats < this.bar ? -this.bar / 2 : 0;
    this.seg = preview ? { key: 'verse', start: 0, from: 0, end: 3 * this.bar, then: 'outro', d: disc } : this.make(initial, 0);
  }
  private make(key: SectionKey, start: number): Seg {
    return { key, start, from: 0, end: start + this.disc.sections[key].beats, then: key === 'outro' ? 'stop' : loopKey(key) ? key : 'verse', d: this.disc };
  }
  get section(): SectionKey | 'break' | null { return this.done ? null : this.paused ? 'break' : this.seg.key; }
  /** Section to light on the pedal: a FILL shows its destination, a pending Break shows the current loop. */
  get display(): SectionKey | 'break' | null { if (this.done) return null; if (this.paused) return 'break'; if (this.seg.key === 'fill') return this.queued ? this.queued.then as SectionKey : this.seg.then === 'stop' ? 'outro' : this.seg.then; if (this.queued?.key === 'fill') return this.queued.then as SectionKey; return this.seg.key; }
  get outroLocked() { return !this.done && (this.seg.key === 'outro' || this.queued?.key === 'outro'); }
  private splice(key: 'fill' | 'outro', beat: number, then: LoopKey = 'verse') {
    const now = Math.max(beat, this.cursor);
    const at = this.phaseOrigin + Math.ceil((now - this.phaseOrigin) / this.unit - EPS) * this.unit;
    const pos = ((at - this.phaseOrigin) % this.bar + this.bar) % this.bar;
    const next: Seg = { key, start: at - pos, from: pos, end: at - pos + this.disc.sections[key].beats, then: key === 'outro' ? 'stop' : then, d: this.disc };
    this.breakEvents = []; this.breakAt = null;
    this.seg.end = at; this.queued = next;
  }
  /** Disc currently sounding. */
  get current(): DrumDisc { return this.seg.d; }
  private adopt(d: DrumDisc, at: number) { this.disc = d; this.bar = barBeats(d.ts); this.unit = 4 / d.ts[1]; this.phaseOrigin = at; this.pending = null; }
  /** Disc change while playing: INTRO/FILL finish into the new disc; loops splice the old disc's FILL; OUTRO finishes into the new MAIN; Break waits and resumes with the new FILL. */
  swap(d: DrumDisc, beat: number) {
    if (this.done) return;
    if (this.preview) { const now = Math.max(beat, this.cursor); const at = this.phaseOrigin + Math.ceil((now - this.phaseOrigin) / this.bar - EPS) * this.bar; this.breakEvents = []; this.breakAt = null; this.seg.end = at; const b = barBeats(d.ts); this.queued = { key: 'verse', start: at, from: 0, end: at + 3 * b, then: 'outro', d }; this.adopt(d, at); return; }
    if (this.paused) { this.adopt(d, this.cursor); return; }
    if (this.breakAt === null && !this.outroLocked && loopKey(this.seg.key) && !this.queued) this.splice('fill', beat, this.seg.key);
    this.pending = d;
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
    if (this.pending) this.adopt(this.pending, at);
    this.phaseOrigin = at; this.seg = this.make('fill', at); this.seg.then = target;
  }
  break_(beat: number) {
    if (this.done || this.outroLocked) return;
    if (this.paused) { this.resume(this.returnTo, beat); return; }
    this.returnTo = loopKey(this.seg.key) ? this.seg.key : this.queued && loopKey(this.queued.then as SectionKey) ? this.queued.then as LoopKey : loopKey(this.seg.then as SectionKey) ? this.seg.then as LoopKey : 'verse';
    if (this.breakAt !== null) return;
    // Break lands on the next beat boundary so the current groove is not cut mid-beat.
    const now = Math.max(beat, this.cursor);
    const at = this.phaseOrigin + Math.ceil((now - this.phaseOrigin) / this.unit - EPS) * this.unit;
    this.queued = null; this.breakAt = at;
    const v = BREAK_VELOCITY;
    this.breakEvents = [{ beat: at, note: 36, velocity: v.kick, fixed: true }, { beat: at, note: 46, velocity: v.open, fixed: true }, { beat: at + .5, note: 44, velocity: v.foot, fixed: true }];
  }
  private advance() {
    if (this.queued) { this.seg = this.queued; this.queued = null; return; }
    const at = this.seg.end;
    if (this.pending) this.adopt(this.pending, at);
    else if (this.seg.d !== this.disc) this.phaseOrigin = at;
    if (this.seg.then === 'stop') { if (this.seg.d !== this.disc) { this.seg = this.make('verse', at); return; } this.done = true; return; }
    this.seg = this.make(this.seg.then, at);
  }
  render(to: number): DrumEvent[] {
    const out: DrumEvent[] = [];
    if (this.breakAt !== null && !this.paused) {
      const at = this.breakAt;
      if (to < at - EPS) return this.play(to);
      out.push(...this.play(at)); this.cursor = at; this.paused = true; this.breakAt = null;
    }
    if (this.paused) {
      for (const e of this.breakEvents) if (e.beat >= this.cursor - EPS && e.beat < to - EPS) out.push(e);
      this.breakEvents = this.breakEvents.filter(e => e.beat >= to - EPS);
      if (this.queued && to >= this.seg.end) { this.cursor = this.seg.end; this.paused = false; this.advance(); return [...out, ...this.render(to)]; }
      this.cursor = Math.max(this.cursor, to); return out;
    }
    return [...out, ...this.play(to)];
  }
  private play(to: number): DrumEvent[] {
    const out: DrumEvent[] = [];
    while (!this.done && this.cursor < to - EPS) {
      const s = this.seg, until = Math.min(s.end, to);
      const tracks = s.d.tracks ?? [{ channel: DRUM_CHANNEL, sections: s.d.sections }];
      for (const track of tracks) {
        const notes = track.sections[s.key].notes;
        // Binary search skips consumed notes; no per-tick full-section scans.
        const localFrom = Math.max(s.from, this.cursor - s.start) * PPQ;
        let lo = 0, hi = notes.length;
        while (lo < hi) { const mid = (lo + hi) >>> 1; if ((notes[mid]?.[0] ?? Infinity) < localFrom - EPS) lo = mid + 1; else hi = mid; }
        for (let i = lo; i < notes.length; i++) {
          const n = notes[i]; if (!n) continue;
          const beat = s.start + n[0] / PPQ; if (beat >= until - EPS) break;
          out.push({ beat, note: n[1], velocity: n[2], channel: track.channel, ...(n[3] !== undefined ? { duration: Math.min(n[3] / PPQ, s.end - beat), anchor: n[4] ?? n[1], position: s.start + (n[5] ?? n[0]) / PPQ - this.phaseOrigin } : {}) });
        }
      }
      this.cursor = until;
      if (this.cursor >= s.end - EPS) this.advance();
    }
    return out.sort((a, b) => a.beat - b.beat);
  }
}
