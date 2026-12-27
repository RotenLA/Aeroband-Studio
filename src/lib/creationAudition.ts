/**
 * What an audition plays. The whole-piece audition is fixed: one bar of the verse on C, one bar of the chorus on G, then
 * the full outro on C ending on a long bass root and, in a style pack, a single down strum. Pure functions.
 */
import { A_TO_C } from './creationGenerate';
import { keyAllowedPitches, mapBassPitch } from './bassMapping';
import { DEFAULT_CHORDS, MUTE, chordMidi, type Chord } from './chords';
import { BASS_ROOT, DEFAULT_VELOCITY, bassVelocity, cellKey, draftSteps, hitCount, isPartPattern, patternHasTone, stepsPerBar, type Draft, type SectionId, type TrackId } from './creation';
import { NOTE_LEN_TICKS, PICK_NOISE_NOTE, PREVIEW_CHORD, STEP_TICKS, pickNoiseVelocity, sectionEvents, type RhythmEvent } from './creationRhythm';
import type { Segment } from './creationPlayer';

/** Velocity of the closing down strum: the editor's default, so it does not jump out. */
export const CLOSING_STRUM_VELOCITY = 80;
export const transposeStrings = (strings: readonly number[], transpose: number) => strings.map(n => n === MUTE ? MUTE : n + transpose);
/** A drum-machine bass is written on the root of C; it follows the chord by the guitar's own bass mapping. */
export function bassForChord(note: number, chord: Chord, transpose = 0) {
  const source = note - A_TO_C;
  return mapBassPitch(source, source, chord, keyAllowedPitches(chord, 0), { random: () => 0 }) + transpose;
}

export type AuditionOptions = { bass: boolean; transpose: number; part1Available?: boolean };
type Ev = Segment['events'][number];
function trackEvents(draft: Draft, track: TrackId, section: SectionId, steps: number, chord: Chord, o: AuditionOptions): Ev[] {
  if (!patternHasTone(draft, track, section) || (track === 'part1' && o.part1Available === false)) return [];
  if (track !== 'rhythm' && draft.partType[track] === 'key') return [];
  return sectionEvents(track, draft.cells[cellKey(track, section)], steps)
    .filter(ev => ev.voice !== 'bass' || o.bass)
    .map(ev => ({ track, ...(isPartPattern(section) ? { pattern: section } : {}), ev: ev.voice === 'bass' ? { ...ev, note: bassForChord(ev.note, chord, o.transpose) } : ev }));
}
/** One section of one track (a cell or the strip being edited), on the chord chosen for audition. */
export function stripAudition(draft: Draft, track: TrackId, section: SectionId, chord: Chord, o: AuditionOptions): Segment[] {
  const steps = draftSteps(draft, track, section);
  const events = trackEvents(draft, track, section, steps, chord, o);
  return events.length ? [{ section, steps, events }] : [];
}
export function wholeAudition(draft: Draft, o: AuditionOptions & { style: boolean }): Segment[] {
  const bar = stepsPerBar(draft.meter), barTicks = bar * STEP_TICKS;
  const c = DEFAULT_CHORDS[0]!, g = DEFAULT_CHORDS[4]!;
  const on = (chord: Chord, tap: number) => ({ strings: transposeStrings(chordMidi(chord), o.transpose), tap: o.bass ? tap : null });
  const parts = o.style ? (['part1', 'part2'] as const).filter(t => draft.partType[t] !== 'key') : [];
  const cTap = PREVIEW_CHORD.notes[0], gTap = PREVIEW_CHORD.notes[4];

  const verse = [...trackEvents(draft, 'rhythm', 'verse', bar, c, o), ...parts.flatMap(t => trackEvents(draft, t, 'pick', bar, c, o))];
  const chorus = [...trackEvents(draft, 'rhythm', 'chorus', bar, g, o), ...parts.flatMap(t => trackEvents(draft, t, 'strum', bar, g, o))];

  const outroSteps = draftSteps(draft, 'rhythm', 'outro');
  const outro = trackEvents(draft, 'rhythm', 'outro', outroSteps, c, o)
    // The second bar's bass is replaced by the closing root; a note of bar one stops before it.
    .filter(x => x.ev.voice !== 'bass' || x.ev.tick < barTicks)
    .map(x => x.ev.voice === 'bass' ? { ...x, ev: { ...x.ev, duration: Math.min(x.ev.duration, barTicks - x.ev.tick - 10) } } : x);
  const hasBass = o.bass && [...verse, ...chorus, ...outro].some(x => x.ev.voice === 'bass');
  if (hasBass) outro.push({ track: 'rhythm', ev: { voice: 'bass', note: bassForChord(BASS_ROOT, c, o.transpose), tick: barTicks, duration: barTicks - 10, velocity: bassVelocity(DEFAULT_VELOCITY) } });
  for (const track of parts) {
    if (!patternHasTone(draft, track, 'strum') || (track === 'part1' && o.part1Available === false)) continue;
    if (!hitCount(draft.cells[cellKey(track, 'pick')]) && !hitCount(draft.cells[cellKey(track, 'strum')])) continue;
    outro.push(...trackEvents(draft, track, 'strum', bar, c, o));
    const close = (ev: Omit<RhythmEvent, 'tick' | 'duration'>) => outro.push({ track, pattern: 'strum', ev: { ...ev, tick: barTicks, duration: NOTE_LEN_TICKS } });
    close({ voice: 'fret', note: 0, velocity: CLOSING_STRUM_VELOCITY });
    close({ voice: 'pick', note: PICK_NOISE_NOTE, velocity: pickNoiseVelocity(CLOSING_STRUM_VELOCITY) });
  }
  outro.sort((a, b) => a.ev.tick - b.ev.tick);
  if (![...verse, ...chorus, ...outro].length) return [];
  return [
    { section: 'verse', steps: bar, chord: on(c, cTap), events: verse },
    { section: 'chorus', steps: bar, chord: on(g, gTap), events: chorus },
    { section: 'outro', steps: outroSteps, chord: on(c, cTap), events: outro },
  ];
}
