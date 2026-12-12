import data from '@/data/drumDiscs.json';
import { DrumTransport, drumMessage, type DrumDisc, type SectionKey } from './drumPlayback';
export const DRUM_DISCS = (data as unknown as { styles: { style: string; discs: DrumDisc[] }[] }).styles.map(s => s.discs);
export const discAt = (style: number, disc: number): DrumDisc | null => DRUM_DISCS[style]?.[disc] ?? null;
export type DrumSnapshot = { selected: { style: number; disc: number }; playing: { style: number; disc: number; preview: boolean } | null; section: SectionKey | 'break' | null };
type Send = (data: number[], timestamp: number) => void;
/** Note-ons are dispatched only when due: no un-cancellable future MIDI survives a section/tempo change. */
export class DrumEngine {
  private listeners = new Set<() => void>();
  private snap: DrumSnapshot = { selected: { style: 0, disc: 0 }, playing: null, section: null };
  private transport: DrumTransport | null = null;
  private timer: ReturnType<typeof setInterval> | null = null;
  private anchorTime = 0; private anchorBeat = 0; private bpm = 120;
  private releases: { beat: number; note: number; channel: number }[] = [];
  private out: Send | null = null;
  onMissingOutput: (() => void) | null = null;
  subscribe = (l: () => void) => { this.listeners.add(l); return () => { this.listeners.delete(l); }; };
  getSnapshot = () => this.snap;
  private set(p: Partial<DrumSnapshot>) { this.snap = { ...this.snap, ...p }; this.listeners.forEach(l => l()); }
  setOutput(send: Send | null) { this.out = send; }
  setBpm(bpm: number) { if (!(bpm > 0) || bpm === this.bpm) return; const now = performance.now(); this.anchorBeat = this.beatAt(now); this.anchorTime = now; this.bpm = bpm; this.tick(); }
  get tempo() { return this.bpm; }
  get locked() { return this.transport?.outroLocked ?? false; }
  private beatAt(t: number) { return this.anchorBeat + (t - this.anchorTime) * this.bpm / 60000; }
  select(style: number, disc: number) { if (discAt(style, disc)) this.set({ selected: { style, disc } }); }
  private send(d: number[], t: number) { try { this.out?.(d, t); } catch { /* closed */ } }
  private silence() { const channels = new Set([9, ...this.releases.map(r => r.channel)]); for (const ch of channels) this.send([0xB0 | ch, 123, 0], performance.now()); this.releases = []; }
  private start(style: number, disc: number, preview: boolean, initial: SectionKey = 'introA') {
    if (this.transport?.outroLocked) return;
    const d = discAt(style, disc); if (!d) return;
    if (this.transport) this.silence();
    if (!this.out) this.onMissingOutput?.();
    this.transport = new DrumTransport(d, preview, initial);
    this.anchorTime = performance.now(); this.anchorBeat = 0;
    if (!this.timer) this.timer = setInterval(() => this.tick(), 4);
    this.set({ playing: { style, disc, preview }, section: this.transport.section }); this.tick();
  }
  private finish() { if (this.timer) clearInterval(this.timer); this.timer = null; this.transport = null; this.silence(); this.set({ playing: null, section: null }); }
  private tick() {
    const tr = this.transport; if (!tr) return;
    const now = performance.now(), beat = this.beatAt(now);
    const due = this.releases.filter(r => r.beat <= beat); this.releases = this.releases.filter(r => r.beat > beat);
    for (const r of due) this.send([0x80 | r.channel, r.note, 0], now);
    for (const e of tr.render(beat + 1e-5)) {
      const ch = e.channel ?? 9;
      if (e.note === 44 && tr.section === 'break') this.send([0x89, 46, 0], now);
      this.send(ch === 9 ? drumMessage(e.note, e.velocity, true) : [0x90 | ch, e.note, e.velocity], now);
      this.releases.push({ beat: e.beat + (e.note === 46 && tr.section === 'break' ? .5 : .12), note: e.note, channel: ch });
    }
    if (tr.done && beat >= tr.cursor) { this.finish(); return; }
    if (tr.section !== this.snap.section) this.set({ section: tr.section });
  }
  stop() { this.transport?.stop(this.beatAt(performance.now())); this.tick(); }
  /** Safety stop on disconnect/unmount, not a musical command. */
  halt() { this.finish(); }
  preview(style: number, disc: number) { const p = this.snap.playing; if (p?.preview && p.style === style && p.disc === disc) this.stop(); else this.start(style, disc, true); }
  toggleSelected() { if (this.snap.playing) this.stop(); else this.start(this.snap.selected.style, this.snap.selected.disc, false); }
  /** 0 Toggle A, 1 Toggle B, 2 MAIN, 3 CHORUS, 4 Break, 5 BRIDGE. */
  pedal(sub: number) {
    const tr = this.transport;
    if (tr?.outroLocked) return;
    if (sub === 0 || sub === 1) { if (tr) this.stop(); else this.start(this.snap.selected.style, this.snap.selected.disc, false, sub === 0 ? 'introA' : 'introB'); return; }
    if (sub === 4) { if (tr) { this.silence(); tr.break_(this.beatAt(performance.now())); this.tick(); } return; }
    const target = sub === 3 ? 'chorus' : sub === 5 ? 'bridge' : 'verse';
    if (!tr) this.start(this.snap.selected.style, this.snap.selected.disc, false, target);
    else { tr.section_(target, this.beatAt(performance.now())); this.tick(); }
  }
}
export const drumEngine = new DrumEngine();
