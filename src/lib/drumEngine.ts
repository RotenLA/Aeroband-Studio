import data from '@/data/drumDiscs.json';
import { DrumTransport, drumMessage, type DrumDisc, type SectionKey } from './drumPlayback';
/** Discs built by scripts/build-drum-discs.py from the user's Groove Monkee Mega Pack GM (GM keys, unchanged notes). */
export const DRUM_DISCS = (data as unknown as { styles: { style: string; discs: DrumDisc[] }[] }).styles.map(s => s.discs);
export const discAt = (style: number, disc: number): DrumDisc | null => DRUM_DISCS[style]?.[disc] ?? null;
export type DrumSnapshot = { selected: { style: number; disc: number }; playing: { style: number; disc: number; preview: boolean } | null; section: SectionKey | null };
type Send = (data: number[], timestamp: number) => void;
const LOOKAHEAD_MS = 120, TICK_MS = 25, GATE_MS = 60;
/** One shared drum player: every play button and the pedal use it, so playback is always mutually exclusive. Sends MIDI only, never guitar protocol. */
class DrumEngine {
  private listeners = new Set<() => void>();
  private snap: DrumSnapshot = { selected: { style: 0, disc: 0 }, playing: null, section: null };
  private transport: DrumTransport | null = null;
  private timer: ReturnType<typeof setInterval> | null = null;
  private anchorTime = 0; private anchorBeat = 0; private bpm = 120;
  private out: Send | null = null;
  onMissingOutput: (() => void) | null = null;
  subscribe = (l: () => void) => { this.listeners.add(l); return () => { this.listeners.delete(l); }; };
  getSnapshot = () => this.snap;
  private set(p: Partial<DrumSnapshot>) { this.snap = { ...this.snap, ...p }; this.listeners.forEach(l => l()); }
  setOutput(send: Send | null) { this.out = send; }
  setBpm(bpm: number) { if (!(bpm > 0)) return; const now = performance.now(); this.anchorBeat = this.beatAt(now); this.anchorTime = now; this.bpm = bpm; }
  get tempo() { return this.bpm; }
  private beatAt(t: number) { return this.anchorBeat + (t - this.anchorTime) * this.bpm / 60000; }
  private timeAt(beat: number) { return this.anchorTime + (beat - this.anchorBeat) * 60000 / this.bpm; }
  select(style: number, disc: number) { if (discAt(style, disc)) this.set({ selected: { style, disc } }); }
  private send(d: number[], t: number) { try { this.out?.(d, t); } catch { /* output closed */ } }
  private silence() { this.send([0xB9, 123, 0], performance.now()); }
  private start(style: number, disc: number, preview: boolean) {
    const d = discAt(style, disc); if (!d) return;
    if (this.transport) this.silence();
    if (!this.out) this.onMissingOutput?.();
    this.transport = new DrumTransport(d, preview);
    this.anchorTime = performance.now() + 30; this.anchorBeat = 0;
    if (!this.timer) this.timer = setInterval(() => this.tick(), TICK_MS);
    this.set({ playing: { style, disc, preview }, section: this.transport.section });
    this.tick();
  }
  private finish() { if (this.timer) clearInterval(this.timer); this.timer = null; this.transport = null; this.set({ playing: null, section: null }); }
  private tick() {
    const tr = this.transport; if (!tr) return;
    const now = performance.now();
    for (const e of tr.render(this.beatAt(now + LOOKAHEAD_MS))) {
      const t = this.timeAt(e.beat);
      this.send(drumMessage(e.note, e.velocity, true), t); this.send(drumMessage(e.note, 0, false), t + GATE_MS);
    }
    if (tr.done && this.beatAt(now) >= tr.cursor) { this.finish(); return; }
    if (tr.section !== this.snap.section) this.set({ section: tr.section });
  }
  /** Spliced stop (OUTRO on the next beat). */
  stop() { this.transport?.stop(this.beatAt(performance.now())); this.tick(); }
  /** Immediate silence, used on disconnect. */
  halt() { if (this.transport) this.silence(); this.finish(); }
  preview(style: number, disc: number) { const p = this.snap.playing; if (p && p.preview && p.style === style && p.disc === disc) this.stop(); else this.start(style, disc, true); }
  toggleSelected() { const p = this.snap.playing, s = this.snap.selected; if (p && !p.preview && p.style === s.style && p.disc === s.disc) this.stop(); else this.start(s.style, s.disc, false); }
  /** Pedal: 0 = on/off, 1 = verse, 2 = chorus. */
  pedal(sub: number) {
    const p = this.snap.playing;
    if (sub === 0) { if (p && !p.preview) this.stop(); else this.start(this.snap.selected.style, this.snap.selected.disc, false); return; }
    const target = sub === 2 ? 'chorus' : 'verse';
    if (!p || p.preview) { this.start(this.snap.selected.style, this.snap.selected.disc, false); this.transport?.section_(target, 0); return; }
    this.transport?.section_(target, this.beatAt(performance.now())); this.tick();
  }
}
export const drumEngine = new DrumEngine();
