import { songTimeline, songChord, scalePitches, songTempo, type Song } from './songbook';
import data from '@/data/drumDiscs.json';
import bassData from '@/data/bassTracks.json';
import keysData from '@/data/keysTracks.json';
import { cellsPerBar, chordPageFor, type TrackTs, type ChordPages, createChordPages } from './chordTrack';
import { mapBassPitch, harmonicPosition, nearestRootShift, keyAllowedPitches, bassCandidatePitches, bassDecision, keysCandidatePitches, mapKeysPitch, samePitchAction, KEYS_LOWEST } from './bassMapping';
import { C_KEY, inKey, keyPitch, type MusicKey } from './musicKey';
import { pitchClass, type Chord } from './chords';
import type { AccompanimentTrack } from './drumPlayback';
import { DrumTransport, drumMessage, KEYS_CHANNEL, type DrumEvent, type DrumDisc, type SectionKey } from './drumPlayback';
export const DRUM_DISCS: DrumDisc[][] = (data as unknown as { styles: { style: string; discs: DrumDisc[] }[] }).styles.map((s, style) => s.discs.map((d, disc) => ({ ...d, tracks: [{ channel: 9, sections: d.sections }, ...((bassData as unknown as AccompanimentTrack[][])[style]?.[disc] ? [(bassData as unknown as AccompanimentTrack[][])[style]![disc]!] : []), ...((keysData as unknown as AccompanimentTrack[][])[style]?.[disc] ? [(keysData as unknown as AccompanimentTrack[][])[style]![disc]!] : [])] })));
const keysProgram = (d: DrumDisc | null | undefined) => d?.tracks?.find(t => t.channel === KEYS_CHANNEL)?.program ?? 65;
export const discAt = (style: number, disc: number): DrumDisc | null => DRUM_DISCS[style]?.[disc] ?? null;
export type DrumSnapshot = { selected: { style: number; disc: number }; playing: { style: number; disc: number; preview: boolean } | null; section: SectionKey | 'break' | null; display: SectionKey | 'break' | null; tempo: number; tempoLocked: boolean; phaseOrigin: number; trackBeat: number; bassEnabled: boolean; bassChannel: number; chordSection: 'verse' | 'chorus' | 'bridge' | null };
/** Hi-hats, crashes, rides, china, bell, splash: played at 0.8x because the guitar's speaker makes cymbals stand out. Break hits keep fixed velocities. */
export const CYMBAL_NOTES = new Set([42, 44, 46, 49, 51, 52, 53, 55, 57, 59]);
export const CYMBAL_SCALE = 0.8;
export const scaledVelocity = (note: number, velocity: number, fixed = false) => !fixed && CYMBAL_NOTES.has(note) ? Math.max(1, Math.round(velocity * CYMBAL_SCALE)) : velocity;
type Send = (data: number[], timestamp: number) => void;
/** Note-ons are dispatched only when due: no un-cancellable future MIDI survives a section/tempo change. */
export class DrumEngine {
  private listeners = new Set<() => void>();
  private snap: DrumSnapshot = { selected: { style: 0, disc: 0 }, playing: null, section: null, display: null, tempo: discAt(0, 0)?.bpm ?? 120, tempoLocked: false, phaseOrigin: 0, trackBeat: 0, bassEnabled: false, bassChannel: 6, chordSection: null };
  private transport: DrumTransport | null = null;
  private timer: ReturnType<typeof setInterval> | null = null;
  private anchorTime = 0; private anchorBeat = 0; private bpm = discAt(0, 0)?.bpm ?? 120;
  private releases: { beat: number; note: number; channel: number; start?: number }[] = [];
  private keysProgramSent = -1;
  private out: Send | null = null;
  private song: Song | null = null;
  private songMode = false;
  get songSection(){return this.transport?.songSection??null;}
  setSongMode(song:Song|null){if(this.snap.playing)this.halt();this.songMode=!!song;this.song=song;if(song&&!this.snap.tempoLocked)this.applyTempo(song.bpm);else if(!song)this.followTempo(discAt(this.snap.selected.style,this.snap.selected.disc));}
  updateSong(song:Song){this.song=song;if(this.songMode&&!this.snap.playing&&!this.snap.tempoLocked)this.applyTempo(song.bpm);}
  playSong(song:Song){this.halt();this.songMode=true;this.song=song;this.applyTempo(songTempo(this.snap.tempoLocked,this.bpm,song.bpm));this.start(this.snap.selected.style,this.snap.selected.disc,false,song.sections[0].type);}
  private liveChordMode = false;
  private liveChord: Chord | null = null;
  private liveChordEntry = false;
  /** Live OCC comes from the serial fret map, never MIDI or a second clock. */
  setLiveChord(enabled: boolean, chord: Chord | null) {
    if (enabled && chord && (!this.liveChordMode || !this.liveChord || pitchClass(chord) !== pitchClass(this.liveChord) || chord.attr !== this.liveChord.attr)) this.liveChordEntry = true;
    this.liveChordMode = enabled; this.liveChord = chord;
  }
  private pages: ChordPages = createChordPages();
  private trackTs: TrackTs = [4, 4];
  private segmentedChords = true;
  private bassBreak = false;
  private previousBass: number | undefined;
  // Reuse the first contextual snap on repeated musical cells, so previous-note ties cannot change a loop.
  private bassPitchCache = new Map<string, number>();
  private key: MusicKey = C_KEY;
  private transpose = 0;
  /** Chord-track chords are degrees; the key turns them into sounding chords and selects the allowed notes. */
  setKey(key: MusicKey) { this.key = key; }
  /** Guitar transpose (capo) applied last to bass output; sounding notes are released at the pitch they started with. */
  setTranspose(semitones: number) {
    const t = Number.isInteger(semitones) ? Math.max(-12, Math.min(12, semitones)) : 0;
    if (t === this.transpose) return;
    this.transpose = t;
    const now = performance.now(), ch = this.snap.bassChannel;
    for (const r of this.releases) if ((r.channel === ch && r.note !== 8) || r.channel === KEYS_CHANNEL) this.send([0x80 | r.channel, r.note, 0], now);
    this.releases = this.releases.filter(r => (r.channel !== ch || r.note === 8) && r.channel !== KEYS_CHANNEL);
  }
  setChordTrack(bars: (Chord | null)[][], ts: TrackTs) { this.setChordPages({ ...this.pages, verse: { ...this.pages.verse, bars } }, ts); }
  setChordPages(pages: ChordPages, ts: TrackTs, segmented = true) { this.pages = pages; this.trackTs = ts; this.segmentedChords = segmented; }
  private clearChannel(ch: number) {
    const now = performance.now();
    for (const r of this.releases) if (r.channel === ch) this.send([0x80 | ch, r.note, 0], now);
    for (const cc of [64, 123]) this.send([0xB0 | ch, cc, 0], now);
    this.releases = this.releases.filter(r => r.channel !== ch);
  }
  private bassOff() { this.clearChannel(this.snap.bassChannel); this.clearChannel(KEYS_CHANNEL); this.previousBass = undefined; }
  /** Keys: bank 0, PG65 piano / PG66 Rhodes (0-based wire values), Poly Mode On (CC127). */
  private keysSetup(d: DrumDisc | null | undefined) {
    if (!this.snap.bassEnabled || !d) return;
    const program = keysProgram(d), now = performance.now();
    this.send([0xB0 | KEYS_CHANNEL, 0, 0], now); this.send([0xC0 | KEYS_CHANNEL, program], now); this.send([0xB0 | KEYS_CHANNEL, 127, 0], now);
    this.keysProgramSent = program;
  }
  private bassSetup() { if (this.snap.bassEnabled) { this.send([0xB0 | this.snap.bassChannel, 0, 0], performance.now()); this.send([0xC0 | this.snap.bassChannel, 82], performance.now()); this.send([0xB0 | this.snap.bassChannel, 126, 1], performance.now()); } }
  setBass(enabled: boolean, channel = this.snap.bassChannel) {
    if (!Number.isInteger(channel) || channel < 0 || channel > 15) return;
    if (enabled === this.snap.bassEnabled && channel === this.snap.bassChannel) return;
    this.tick(); this.bassOff(); this.set({ bassEnabled: enabled, bassChannel: channel }); this.bassSetup(); this.keysSetup(this.transport?.current ?? discAt(this.snap.selected.style, this.snap.selected.disc));
  }
  private chordAt(position: number, section: 'verse' | 'chorus' | 'bridge' = 'verse'): Chord {
    if (this.liveChordMode && this.liveChord) return this.liveChord;
    const c = this.trackChordAt(position, section);
    return this.songMode ? c : inKey(c, this.key);
  }
  private trackChordAt(position: number, section: 'verse' | 'chorus' | 'bridge'): Chord {
    if(this.songMode&&this.song&&this.transport?.songSection!=null){const c=songChord(this.song,this.transport?.songSection??0,position+(this.transport?.songChordOffset??0));if(c)return c;}
    const page = chordPageFor(this.pages, section, this.segmentedChords), bars = page.bars, count = page.length;
    const bar = this.trackTs[0] * 4 / this.trackTs[1], n = cellsPerBar(this.trackTs);
    const index = Math.max(0, Math.floor(harmonicPosition(position, bar / n) / (bar / n)));
    for (let i = 0; i < count * n; i++) { const slot = ((index - i) % (count * n) + count * n) % (count * n); const c = bars[Math.floor(slot / n)]?.[slot % n]; if (c) return c; }
    return { letter: 5, acc: 0, attr: 21 };
  }
  onBeforeStart: (() => void) | null = null;
  onMissingOutput: (() => void) | null = null;
  subscribe = (l: () => void) => { this.listeners.add(l); return () => { this.listeners.delete(l); }; };
  getSnapshot = () => this.snap;
  private set(p: Partial<DrumSnapshot>) { this.snap = { ...this.snap, ...p }; this.listeners.forEach(l => l()); }
  setOutput(send: Send | null) { this.out = send; this.bassSetup(); this.keysSetup(this.transport?.current ?? discAt(this.snap.selected.style, this.snap.selected.disc)); }
  setBpm(bpm: number) { if (!Number.isFinite(bpm) || bpm <= 0) return; this.applyTempo(bpm); this.tick(); }
  private applyTempo(bpm: number) {
    if (!Number.isFinite(bpm) || bpm <= 0 || bpm === this.bpm) return;
    const now = performance.now(); this.anchorBeat = this.beatAt(now); this.anchorTime = now; this.bpm = bpm;
    this.set({ tempo: bpm, phaseOrigin: now + ((this.transport?.musicalOrigin ?? 0) - this.anchorBeat) * 60000 / bpm });
  }
  setTempoLocked(locked: boolean) {
    if (locked === this.snap.tempoLocked) return;
    this.set({ tempoLocked: locked });
    if (!locked) this.followTempo(this.transport?.section === 'break' ? this.transport.disc : this.transport?.current ?? discAt(this.snap.selected.style, this.snap.selected.disc));
    this.tick();
  }
  private followTempo(d: DrumDisc | null) { if (!this.snap.tempoLocked) { if(this.songMode&&this.song)this.applyTempo(this.song.bpm);else if(d)this.applyTempo(d.bpm); } }
  get tempo() { return this.bpm; }
  get locked() { return this.transport?.outroLocked ?? false; }
  private beatAt(t: number) { return this.anchorBeat + (t - this.anchorTime) * this.bpm / 60000; }
  /** Selecting while the accompaniment plays swaps discs on the musical boundary; previews ignore selection. */
  select(style: number, disc: number) {
    const d = discAt(style, disc);
    if (!d) { if (disc === -1) { if (this.transport) this.halt(); this.set({ selected: { style, disc } }); } return; }
    const s = this.snap.selected; if (s.style === style && s.disc === disc) return;
    this.set({ selected: { style, disc } });
    const tr = this.transport;
    if (tr && !tr.preview && tr.disc !== d) { tr.swap(d, this.beatAt(performance.now())); if (tr.section === 'break') this.followTempo(d); this.tick(); }
    else if (!tr) this.followTempo(d);
  }
  private indexOf(d: DrumDisc) { for (let style = 0; style < DRUM_DISCS.length; style++) { const disc = DRUM_DISCS[style]?.indexOf(d) ?? -1; if (disc >= 0) return { style, disc }; } return null; }
  private send(d: number[], t: number) { try { this.out?.(d, t); } catch { /* closed */ } }
  private silence() { const channels = new Set([9, this.snap.bassChannel, KEYS_CHANNEL, ...this.releases.map(r => r.channel)]); for (const ch of channels) this.clearChannel(ch); }
  private start(style: number, disc: number, preview: boolean, initial: SectionKey = 'introA') {
    if (this.transport?.outroLocked) return;
    const d = discAt(style, disc); if (!d) return;
    if (this.transport) this.silence();
    if (!this.out) this.onMissingOutput?.();
    this.onBeforeStart?.();
    this.followTempo(d);
    this.transport = new DrumTransport(d, preview, initial);
    if(this.songMode&&this.song&&!preview)this.transport.loadSong(songTimeline(this.song));
    this.anchorTime = performance.now(); this.anchorBeat = 0; this.bassBreak = false; this.previousBass = undefined; this.bassPitchCache.clear(); this.bassSetup(); this.keysSetup(d);
    if (!this.timer) this.timer = setInterval(() => this.tick(), 4);
    this.set({ playing: { style, disc, preview }, section: this.transport.section, display: this.transport.display, phaseOrigin: this.anchorTime }); this.tick();
  }
  private finish() { if (this.timer) clearInterval(this.timer); this.timer = null; this.transport = null; this.previousBass = undefined; this.silence(); this.set({ playing: null, section: null, display: null, trackBeat: 0, chordSection: null }); }
  /** Keys share the bass chord clock and key-aware allowed notes; sent pitch = mapped + transpose. */
  private keysEvent(e: DrumEvent, now: number) {
    const ch = KEYS_CHANNEL;
    if (e.cc !== undefined) { this.send([0xB0 | ch, e.cc, Math.max(0, Math.min(127, e.velocity))], now); return; }
    const tr = this.transport; if (!tr) return;
    if (e.outroRoot) {
      this.clearChannel(ch);
      const chord = this.songMode && this.song ? (songChord(this.song, tr.songSection ?? 0, 0) ?? this.chordAt(0)) : this.chordAt(0, e.bassSection);
      const note = 60 + nearestRootShift(0, pitchClass(chord)) + this.transpose;
      if (!Number.isInteger(note) || note < KEYS_LOWEST || note > 127) return;
      this.send([0x90 | ch, note, e.velocity], now);
      this.releases.push({ beat: e.beat + (e.duration ?? .12), note, channel: ch, start: e.beat });
      return;
    }
    const section = e.bassSection ?? 'verse', position = e.position ?? e.beat;
    const bar = this.trackTs[0] * 4 / this.trackTs[1], cell = bar / cellsPerBar(this.trackTs);
    const harmonic = harmonicPosition(position, cell);
    const chord = this.chordAt(harmonic, section), before = this.chordAt(harmonic - .07, section);
    const boundary = Math.abs(harmonic / cell - Math.round(harmonic / cell)) < 1e-6;
    const strong = boundary && (Math.abs(harmonic / bar - Math.round(harmonic / bar)) < 1e-6 || pitchClass(before) !== pitchClass(chord) || before.attr !== chord.attr);
    const scale = this.songMode && this.song ? scalePitches(this.song.root, this.song.scale) : keyAllowedPitches(chord, keyPitch(this.key));
    const shifted = e.note + nearestRootShift(0, pitchClass(chord));
    const seed = `keys:${tr.current?.name ?? 'live'}:${section}:${Math.round(position * 480)}:${e.note}:${pitchClass(chord)}:${chord.attr}:${scale.join(',')}`;
    const allowed = keysCandidatePitches(chord, scale, strong, shifted, bassDecision(seed));
    const mapped = mapKeysPitch(e.note, chord, allowed, () => bassDecision(`tie:${seed}`));
    if (mapped === null) return;
    const note = mapped + this.transpose;
    if (!Number.isInteger(note) || note < 0 || note > 127) return;
    const sounding = this.releases.find(r => r.channel === ch && r.note === note);
    const action = samePitchAction(sounding ? sounding.start ?? -Infinity : undefined, e.beat);
    if (action === 'drop') return;
    if (action === 'cut') { this.send([0x80 | ch, note, 0], now); this.releases = this.releases.filter(r => r.channel !== ch || r.note !== note); }
    this.send([0x90 | ch, note, e.velocity], now);
    this.releases.push({ beat: e.beat + (e.duration ?? .12), note, channel: ch, start: e.beat });
  }
  private tick() {
    const tr = this.transport; if (!tr) return;
    const now = performance.now(), beat = this.beatAt(now);
    const due = this.releases.filter(r => r.beat <= beat); this.releases = this.releases.filter(r => r.beat > beat);
    for (const r of due) this.send([0x80 | r.channel, r.note, 0], now);
    const events = tr.render(beat + 1e-5);
    const inBreak = tr.section === 'break';
    if (inBreak && !this.bassBreak) { this.bassOff(); }
    this.bassBreak = inBreak;
    for (const e of events) {
      if (e.keys) { if (this.snap.bassEnabled && !inBreak && !(this.liveChordMode && !this.liveChord)) this.keysEvent(e, now); continue; }
      const sourceChannel = e.channel ?? 9;
      const bass = sourceChannel !== 9;
      if (bass && (!this.snap.bassEnabled || inBreak || (this.liveChordMode && !this.liveChord))) continue;
      const ch = bass ? this.snap.bassChannel : 9;
      let note = e.note, duration = e.duration ?? .12;
      if (bass && e.outroRoot) { this.clearChannel(this.snap.bassChannel); this.previousBass = undefined; }
      if (bass) {
        const chord = e.outroRoot&&this.songMode&&this.song?(songChord(this.song,tr.songSection??0,0)??this.chordAt(0)):this.chordAt(e.position ?? e.beat, e.bassSection);
        if (e.outroRoot) note = 45 + nearestRootShift(9, pitchClass(chord));
        else {
          const section = e.bassSection ?? 'verse', position = e.position ?? e.beat;
          const page = chordPageFor(this.pages, section, this.segmentedChords);
          const bar = this.trackTs[0] * 4 / this.trackTs[1], cell = bar / cellsPerBar(this.trackTs);
          const harmonic = harmonicPosition(position, cell);
          const before = this.chordAt(harmonic - .07, section);
          const boundary = Math.abs(harmonic / cell - Math.round(harmonic / cell)) < 1e-6;
          const strong = (this.liveChordMode && this.liveChordEntry) || (boundary && (Math.abs(harmonic / bar - Math.round(harmonic / bar)) < 1e-6 || pitchClass(before) !== pitchClass(chord) || before.attr !== chord.attr));
          this.liveChordEntry = false;
          const scale = this.songMode&&this.song ? scalePitches(this.song.root,this.song.scale) : keyAllowedPitches(chord, keyPitch(this.key));
          const sourceTicks = Math.round((tr.current?.tracks?.find(t => t.channel !== 9)?.sections[section].beats ?? bar * page.length) * 480);
          const chordTicks = Math.round(bar * page.length * 480);
          const gcd = (a: number, b: number): number => b ? gcd(b, a % b) : a;
          const cycle = sourceTicks * chordTicks / gcd(sourceTicks, chordTicks);
          const tick = ((Math.round(position * 480) % cycle) + cycle) % cycle;
          const seed = `${tr.current?.name ?? 'live'}:${section}:${tick}:${e.anchor ?? note}:${pitchClass(chord)}:${chord.attr}:${scale.join(',')}`;
          const allowed = bassCandidatePitches(chord, scale, strong, !!e.gesture, bassDecision(seed));
          const cacheKey = `${seed}:${note}:${allowed.join(',')}:${!!e.gesture}`;
          const cached = this.bassPitchCache.get(cacheKey);
          note = cached ?? mapBassPitch(note, e.anchor ?? note, chord, allowed, {
            random: () => bassDecision(`tie:${seed}`),
            ...(e.gesture ? { gesture: true } : this.previousBass !== undefined ? { previous: this.previousBass } : {}),
          });
          if (cached === undefined) {
            if (this.bassPitchCache.size >= 4096) this.bassPitchCache.clear();
            this.bassPitchCache.set(cacheKey, note);
          }
        }
      }
      const mapped = note;
      if (bass) note += this.transpose;
      if (!Number.isInteger(note) || note < 0 || note > 127) continue;
      if (e.note === 44 && inBreak && !bass) this.send([0x89, 46, 0], now);
      if (bass) {
        // A retrigger cannot be cut off by an older release of the same pitch.
        const sounding = this.releases.find(r => r.channel === ch && r.note === note);
        const action = samePitchAction(sounding ? sounding.start ?? -Infinity : undefined, e.beat);
        if (action === 'drop') continue;
        if (action === 'cut') { this.send([0x80 | ch, note, 0], now); this.releases = this.releases.filter(r => r.channel !== ch || r.note !== note); }
      }
      this.send(bass ? [0x90 | ch, note, e.velocity] : drumMessage(note, scaledVelocity(note, e.velocity, e.fixed), true), now);
      if (bass) this.previousBass = mapped;
      if (!bass && e.note === 46 && inBreak) duration = .5;
      this.releases.push({ beat: e.beat + duration, note, channel: ch, start: e.beat });
      if (!bass && e.fixed && e.note === 36 && this.snap.bassEnabled) {
        this.send([0x90 | this.snap.bassChannel, 8, 70], now);
        this.releases.push({ beat: e.beat + .5, note: 8, channel: this.snap.bassChannel });
      }

    }
    const phaseOrigin = this.anchorTime + (tr.musicalOrigin - this.anchorBeat) * 60000 / this.bpm;
    if (Math.abs(phaseOrigin - this.snap.phaseOrigin) > .1) this.set({ phaseOrigin });
    const trackBeat = this.songMode ? tr.songPosition : tr.chordBeat;
    if (Math.floor(trackBeat * 16) !== Math.floor(this.snap.trackBeat * 16)) this.set({ trackBeat });
    if (tr.chordSection !== this.snap.chordSection) this.set({ chordSection: tr.chordSection });
    if (tr.done && beat >= tr.cursor) { this.finish(); return; }
    const p = this.snap.playing, cur = tr.current;
    if (p && discAt(p.style, p.disc) !== cur) { const at = this.indexOf(cur); if (at) { this.followTempo(cur); this.set({ playing: { ...at, preview: p.preview } }); } if (keysProgram(cur) !== this.keysProgramSent) this.keysSetup(cur); }
    if (tr.section !== this.snap.section || tr.display !== this.snap.display) this.set({ section: tr.section, display: tr.display });
  }
  stop() { this.transport?.stop(this.beatAt(performance.now())); this.tick(); }
  /** Safety stop on disconnect/unmount, not a musical command. */
  halt() { this.finish(); }
  /** Previews are unavailable during accompaniment; another preview disc takes over from the next bar. */
  preview(style: number, disc: number) {
    const p = this.snap.playing, tr = this.transport, d = discAt(style, disc);
    if (p && !p.preview) return;
    if (p?.preview && tr && d) { if (tr.disc === d || (p.style === style && p.disc === disc)) this.stop(); else { tr.swap(d, this.beatAt(performance.now())); this.tick(); } return; }
    this.start(style, disc, true);
  }
  toggleSelected() { if(this.songMode&&this.song){if(this.snap.playing)this.halt();else this.playSong(this.song);return;} if (this.snap.playing) this.stop(); else this.start(this.snap.selected.style, this.snap.selected.disc, false); }
  /** 0 Toggle A, 1 Toggle B, 2 MAIN, 3 CHORUS, 4 Break, 5 BRIDGE. */
  pedal(sub: number) {
    if(this.songMode)return;
    const tr = this.transport;
    if (tr?.outroLocked) return;
    if (sub === 0 || sub === 1) { if (tr) this.stop(); else this.start(this.snap.selected.style, this.snap.selected.disc, false, sub === 0 ? 'introA' : 'introB'); return; }
    if (sub === 4) { if (tr) { this.tick(); const beat = this.beatAt(performance.now()); tr.break_(beat); this.tick(); } return; }
    const target = sub === 3 ? 'chorus' : sub === 5 ? 'bridge' : 'verse';
    if (!tr) this.start(this.snap.selected.style, this.snap.selected.disc, false, target);
    else { this.tick(); const beat = this.beatAt(performance.now()); tr.section_(target, beat); this.tick(); }
  }
}
export const drumEngine = new DrumEngine();
