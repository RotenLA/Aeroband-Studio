import type { SongSpan } from './songbook';
/** Quarter-note timeline, with meter-denominator beats for splice boundaries. */
export type LoopKey = 'verse' | 'chorus' | 'bridge';
export type SectionKey = 'introA' | 'introB' | LoopKey | 'fill' | 'outro';
export type DiscSection = { beats: number; notes: [number, number, number, number?, number?, number?][]; src?: string };
export type AccompanimentTrack = { channel: number; program?: number; sections: Record<SectionKey, DiscSection & { pedal?: number[][] }> };
export const KEYS_CHANNEL = 8;
export type DrumDisc = { name: string; bpm: number; ts: [number, number]; sections: Record<SectionKey, DiscSection>; tracks?: AccompanimentTrack[] };
export type DrumEvent = { beat: number; note: number; velocity: number; channel?: number; fixed?: boolean; duration?: number; anchor?: number; position?: number; bassSection?: LoopKey; outroRoot?: boolean; gesture?: boolean; keys?: boolean; cc?: number };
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
type Seg = { key: SectionKey; start: number; from: number; end: number; then: SectionKey | 'stop'; d: DrumDisc; preserveClock?: boolean; song?: SongSpan };
const loopKey = (k: SectionKey): k is LoopKey => k === 'verse' || k === 'chorus' || k === 'bridge';
export class DrumTransport {
  bar: number;
  unit: number;
  /** Disc for segments made from now on; pending swaps apply at the next segment boundary. */
  disc: DrumDisc;
  private script: SongSpan[] | null = null;
  private scriptIndex = 0;
  get songSection() { return this.seg.song?.section ?? null; }
  get songChordOffset(){return this.seg.song?this.bassOrigin-this.seg.song.sectionStart:0;}
  get songPosition() { return this.seg.song ? Math.max(0,this.cursor-this.seg.song.sectionStart) : 0; }
  loadSong(spans: SongSpan[]) { this.script=spans;this.scriptIndex=0;this.enterSong(); }
  private enterSong() {
    const span=this.script?.[this.scriptIndex];if(!span){this.done=true;return;}
    const old=this.seg?.song;
    this.seg={key:span.key,start:span.start-span.from,from:span.from,end:span.end,then:'stop',d:this.disc,song:span};
    if(!old||old.section!==span.section){this.phaseOrigin=span.sectionStart;if(span.key==='verse'||span.key==='chorus'||span.key==='bridge'){this.bassKey=span.key;this.bassOrigin=span.sectionStart;}else if(span.key!=='outro')this.bassKey=null;}
    if(span.silent){const v=BREAK_VELOCITY;this.breakEvents=[{beat:span.start,note:36,velocity:v.kick,fixed:true},{beat:span.start,note:46,velocity:v.open,fixed:true},{beat:span.start+.5,note:44,velocity:v.foot,fixed:true}];}
  }
  private pending: DrumDisc | null = null;
  cursor = 0;
  done = false;
  private seg: Seg;
  private queued: Seg | null = null;
  private paused = false;
  private returnTo: LoopKey = 'verse';
  private phaseOrigin: number;
  private bassKey: LoopKey | null = null;
  private bassOrigin = 0;
  private lengths: Partial<Record<LoopKey, number>> = {};
  setLoopLengths(lengths: Partial<Record<LoopKey, number>>) { this.lengths = lengths; if (loopKey(this.seg.key) && !this.queued && !this.preview) this.seg.end = this.seg.start + (lengths[this.seg.key] ?? this.disc.sections[this.seg.key].beats); }
  get chordSection() { return this.done ? null : this.bassKey; }
  get chordBeat() { return this.chordSection ? Math.max(0, this.cursor - this.bassOrigin) : 0; }
  get musicalOrigin() { return this.phaseOrigin; }
  private breakEvents: DrumEvent[] = [];
  private breakAt: number | null = null;
  constructor(disc: DrumDisc, readonly preview: boolean, initial: SectionKey = 'introA') {
    this.disc = disc; this.bar = barBeats(disc.ts); this.unit = 4 / disc.ts[1];
    this.phaseOrigin = initial === 'introB' && disc.sections.introB.beats < this.bar ? -this.bar / 2 : 0;
    if (loopKey(initial) || preview) { this.bassKey = preview ? 'verse' : initial as LoopKey; }
    this.seg = preview ? { key: 'verse', start: 0, from: 0, end: 3 * this.bar, then: 'outro', d: disc } : this.make(initial, 0);
  }
  private make(key: SectionKey, start: number): Seg {
    return { key, start, from: 0, end: start + (loopKey(key) ? this.lengths[key] ?? this.disc.sections[key].beats : this.disc.sections[key].beats), then: key === 'outro' ? 'stop' : loopKey(key) ? key : 'verse', d: this.disc };
  }
  private loopEntry(key: LoopKey, at: number, preserveClock: boolean): Seg {
    const next = this.make(key, at);
    if (preserveClock) {
      const length = next.end - at;
      next.start = this.bassOrigin + Math.floor((at - this.bassOrigin) / length) * length;
      next.from = at - next.start; next.end = next.start + length;
    }
    return { ...next, preserveClock };
  }
  get section(): SectionKey | 'break' | null { return this.done ? null : this.paused || this.seg.song?.silent ? 'break' : this.seg.key; }
  /** Section to light on the pedal: a FILL shows its destination, a pending Break shows the current loop. */
  get display(): SectionKey | 'break' | null { if (this.done) return null; if (this.paused || this.seg.song?.silent) return 'break'; if (this.seg.key === 'fill') return this.queued ? this.queued.then as SectionKey : this.seg.then === 'stop' ? 'outro' : this.seg.then; if (this.queued?.key === 'fill') return this.queued.then as SectionKey; return this.seg.key; }
  get outroLocked() { return !this.done && (this.seg.key === 'outro' || this.queued?.key === 'outro'); }
  private splice(key: 'fill' | 'outro', beat: number, then: LoopKey = 'verse') {
    const now = Math.max(beat, this.cursor);
    const at = this.phaseOrigin + (Math.floor((now - this.phaseOrigin) / this.unit + EPS) + 1) * this.unit;
    const pos = ((at - this.phaseOrigin) % this.bar + this.bar) % this.bar;
    const held = this.paused;
    const preserveClock = held && then === this.bassKey;
    const next: Seg = key === 'fill' && pos < EPS
      ? this.loopEntry(then, at, preserveClock)
      : { key, start: at - pos, from: pos, end: at - pos + this.disc.sections[key].beats, then: key === 'outro' ? 'stop' : then, d: this.disc, preserveClock };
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
    if (this.paused) { this.disc = d; this.pending = d; return; }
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
    this.splice('fill', beat, target);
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
    if(this.script){this.scriptIndex++;this.enterSong();return;}
    if (this.queued) { const enteredAt = this.seg.end; this.seg = this.queued; this.queued = null;
      if (loopKey(this.seg.key)) {
        const at = enteredAt;
        if (this.pending) { this.adopt(this.pending, at); this.seg = this.loopEntry(this.seg.key, at, this.seg.preserveClock ?? false); }
        if (!this.seg.preserveClock) this.bassOrigin = at;
        if (loopKey(this.seg.key)) this.bassKey = this.seg.key; this.phaseOrigin = at;
      }
      return; }
    const at = this.seg.end;
    if (this.pending) this.adopt(this.pending, at);
    else if (this.seg.d !== this.disc) this.phaseOrigin = at;
    if (this.seg.then === 'stop') { if (this.seg.d !== this.disc) { this.seg = this.make('verse', at); this.bassKey = 'verse'; this.bassOrigin = at; this.phaseOrigin = at; return; } this.done = true; return; }
    const target = this.seg.then;
    const previous = this.seg;
    if (loopKey(previous.key)) previous.preserveClock = false;
    this.seg = loopKey(target) ? this.loopEntry(target, at, previous.preserveClock ?? false) : this.make(target, at);
    if (loopKey(this.seg.key)) {
      if (!previous.preserveClock && (previous.key !== this.seg.key || previous.d !== this.seg.d)) this.bassOrigin = at;
      this.bassKey = this.seg.key; this.phaseOrigin = at;
    }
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
      if(s.song?.silent){
        out.push(...this.breakEvents.filter(e=>e.beat>=this.cursor-EPS&&e.beat<until-EPS));
        this.breakEvents=this.breakEvents.filter(e=>e.beat>=until-EPS);this.cursor=until;if(this.cursor>=s.end-EPS)this.advance();continue;
      }
      const tracks = s.d.tracks ?? [{ channel: DRUM_CHANNEL, sections: s.d.sections }];
      for (const track of tracks) {
        if (track.channel !== DRUM_CHANNEL) {
          if (!this.bassKey || s.key === 'introA' || s.key === 'introB') continue;
          const finalBar = (s.song?.sectionStart ?? s.start) + barBeats(s.d.ts);
          const keys = track.channel === KEYS_CHANNEL;
          if (s.key === 'outro' && finalBar >= this.cursor - EPS && finalBar < until - EPS) {
            const foot = s.d.sections.outro.notes.find(n => n[1] === 44 && n[0] / PPQ >= barBeats(s.d.ts));
            const end = Math.min(s.end, foot ? s.start + foot[0] / PPQ : s.end);
            // Keys follow the bass tail: one root note, slightly softer.
            if (end > finalBar) out.push({ beat: finalBar, note: keys ? 60 : 45, anchor: keys ? 60 : 45, velocity: keys ? 75 : 85, channel: track.channel, duration: end - finalBar, position: 0, bassSection: this.bassKey, outroRoot: true, ...(keys ? { keys: true } : {}) });
          }
          const bassUntil = s.key === 'outro' ? Math.min(until, finalBar) : until;
          const sec = track.sections[this.bassKey], length = sec.beats;
          if (length <= 0) continue;
          const first = Math.max(0, Math.floor((this.cursor - this.bassOrigin) / length));
          const last = Math.floor((bassUntil - this.bassOrigin) / length);
          if (keys) {
            for (let cycle = first; cycle <= last; cycle++) {
              const origin = this.bassOrigin + cycle * length;
              for (const n of sec.notes) {
                const beat = origin + n[0] / PPQ;
                if (beat < this.cursor - EPS || beat >= bassUntil - EPS) continue;
                out.push({ beat, note: n[1], velocity: n[2], channel: track.channel, duration: Math.min((n[3] ?? 60) / PPQ, s.key === 'outro' ? finalBar - beat : Infinity), anchor: n[1], position: origin + n[0] / PPQ - this.bassOrigin, bassSection: this.bassKey, keys: true });
              }
              for (const c of (sec as { pedal?: number[][] }).pedal ?? []) {
                const beat = origin + (c[0] ?? 0) / PPQ;
                if (beat < this.cursor - EPS || beat >= bassUntil - EPS) continue;
                out.push({ beat, note: -1, velocity: c[1] ?? 0, channel: track.channel, keys: true, cc: 64 });
              }
            }
            continue;
          }
          for (let cycle = first; cycle <= last; cycle++) for (const n of sec.notes) {
            const origin = this.bassOrigin + cycle * length, beat = origin + n[0] / PPQ;
            if (beat < this.cursor - EPS || beat >= bassUntil - EPS) continue;
            const anchorTick = n[5] ?? n[0];
            const gesture = (n[4] ?? n[1]) !== n[1] || anchorTick !== n[0] || sec.notes.some(m => (m[5] ?? m[0]) === anchorTick && m[0] !== n[0]);
            out.push({ beat, note: n[1], velocity: n[2], channel: track.channel, duration: n[3] !== undefined ? Math.min(n[3] / PPQ, s.key === 'outro' ? finalBar - beat : Infinity) : .12, anchor: n[4] ?? n[1], position: origin + anchorTick / PPQ - this.bassOrigin, bassSection: this.bassKey, gesture });
          }
          continue;
        }
        const sec = track.sections[s.key], notes = sec.notes;
        const length = sec.beats;
        if (length <= 0) continue;
        const first = (loopKey(s.key) || (s.song && s.key!=='outro')) ? Math.max(0, Math.floor((this.cursor - s.start) / length)) : 0;
        const last = (loopKey(s.key) || (s.song && s.key!=='outro')) ? Math.floor((until - s.start) / length) : 0;
        for (let cycle = first; cycle <= last; cycle++) {
          const origin = s.start + cycle * length;
          const localFrom = Math.max(s.from, this.cursor - origin) * PPQ;
          let lo = 0, hi = notes.length;
          while (lo < hi) { const mid = (lo + hi) >>> 1; if ((notes[mid]?.[0] ?? Infinity) < localFrom - EPS) lo = mid + 1; else hi = mid; }
          for (let i = lo; i < notes.length; i++) {
            const n = notes[i]; if (!n) continue;
            const beat = origin + n[0] / PPQ; if (beat >= until - EPS) break;
            out.push({ beat, note: n[1], velocity: n[2], channel: track.channel });
          }
        }
      }
      this.cursor = until;
      if (this.cursor >= s.end - EPS) this.advance();
    }
    return out.sort((a, b) => a.beat - b.beat);
  }
}
