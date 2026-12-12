/** Tick-domain arranger; quarter-note positions are independent of UI language. */
export type DrumNote = { beat: number; note: number; velocity: number; duration: number };
export type DrumSection = { beats: number; notes: DrumNote[] };
export type DrumSuite = { bpm: number; beatsPerBar: number; intro: DrumSection; main: DrumSection; outro: DrumSection };
export const DRUM_CHANNEL = 9; // MIDI channel 10, zero-based
/** Require an explicit source mapping: unknown articulations must not become invented GM notes. */
export function gmDrumNote(source: number, mapping: Readonly<Record<number, number>>): number {
  const note = mapping[source];
  if (note === undefined || !Number.isInteger(note) || note < 35 || note > 81) throw new Error(`Unmapped drum note: ${source}`);
  return note;
}
export function drumMessage(note: number, velocity: number, on: boolean): number[] {
  if (!Number.isInteger(note) || note < 35 || note > 81 || !Number.isInteger(velocity) || velocity < 0 || velocity > 127) throw new Error('Invalid GM drum message');
  return [on ? 0x99 : 0x89, note, velocity];
}
export class DrumPlayback {
  private outroAt: number | null = null;
  constructor(readonly suite: DrumSuite, readonly preview: boolean) {
    if (suite.bpm <= 0 || suite.beatsPerBar <= 0 || [suite.intro,suite.main,suite.outro].some(s => s.beats <= 0)) throw new Error('Invalid drum suite');
    if (preview) this.outroAt = 3 * suite.beatsPerBar;
  }
  /** Splice OUTRO at the next quarter-note beat, preserving its current bar position. */
  stop(beat: number) { const at = Math.ceil(beat); this.outroAt = Math.min(this.outroAt ?? Infinity, at); }
  position(beat: number): { section: 'intro' | 'main' | 'outro' | 'stopped'; beat: number } {
    if (this.outroAt !== null && beat >= this.outroAt) {
      const offset = this.preview && this.outroAt === 3 * this.suite.beatsPerBar ? 0 : this.outroAt % this.suite.beatsPerBar;
      const local = beat - this.outroAt + offset;
      return local >= this.suite.outro.beats ? { section:'stopped', beat:0 } : { section:'outro', beat:local };
    }
    if (!this.preview && beat < this.suite.intro.beats) return { section:'intro', beat };
    return { section:'main', beat:(beat - (this.preview ? 0 : this.suite.intro.beats)) % this.suite.main.beats };
  }
}