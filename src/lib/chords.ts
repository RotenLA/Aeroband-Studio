// One-touch chords (semi-auto / auto mode): 7 chord frets, data from 和弦_音阶表.xlsx (src/config/chordTable.json).
// Wire: one-click chords (OCC) 0x80/0x81/0x84 — any string on fret k plays slot k-1; each entry carries guitar and piano parts.
// Simple chords (0x50/0x58) are a separate manual-mode feature with fixed trigger points.
import table from '@/config/chordTable.json';
import type { Command } from '@/lib/protocol/xmos';

export const CHORD_ATTRS: readonly string[] = table.attrs;
const SHAPES: number[][][] = table.shapes;
export const LETTERS = ['C', 'D', 'E', 'F', 'G', 'A', 'B'] as const;
const LETTER_PC = [0, 2, 4, 5, 7, 9, 11];
export const ACCIDENTALS = [{ id: 0, label: '♮', text: '' }, { id: 1, label: '♯', text: '#' }, { id: -1, label: '♭', text: 'b' }, { id: 2, label: '𝄪 ##', text: '##' }, { id: -2, label: '𝄫 bb', text: 'bb' }] as const;
/** Fret 1 → 7 colours (二代 palette). */
export const CHORD_COLORS = ['#04df47', '#0248ff', '#ff7626', '#c900fe', '#1cdedd', '#ffba26', '#e63a36'] as const;
export const CHORD_FRETS = 7;
export const MUTE = 0x7f;

export type Chord = { letter: number; acc: number; attr: number };
export const pitchClass = (c: Chord) => (((LETTER_PC[c.letter] ?? 0) + c.acc) % 12 + 12) % 12;
const SHARP_SPELL = [[0,0],[0,1],[1,0],[1,1],[2,0],[3,0],[3,1],[4,0],[4,1],[5,0],[5,1],[6,0]] as const;
const FLAT_SPELL = [[0,0],[1,-1],[1,0],[2,-1],[2,0],[3,0],[4,-1],[4,0],[5,-1],[5,0],[6,-1],[6,0]] as const;
/** Moves the root by semitones and keeps the attribute; spelling follows the target key. */
export function transposeChord(c: Chord, delta: number, flats = false): Chord {
  const pc = ((pitchClass(c) + delta) % 12 + 12) % 12;
  const [letter, acc] = (flats ? FLAT_SPELL : SHARP_SPELL)[pc] ?? [0, 0];
  return { letter, acc, attr: c.attr };
}
export const chordName = (c: Chord) => {
  const a = CHORD_ATTRS[c.attr] ?? '';
  return `${LETTERS[c.letter] ?? '?'}${ACCIDENTALS.find(x => x.id === c.acc)?.text ?? ''}${a === 'Maj' ? '' : a}`;
};
/** Workbook order is strings 6 → 1 (UI/table order). */
export const chordShape = (c: Chord): number[] => SHAPES[pitchClass(c)]?.[c.attr] ?? [MUTE, MUTE, MUTE, MUTE, MUTE, MUTE];
/** Default left hand: C major diatonic chords on frets 1~7. */
export const DEFAULT_CHORDS: Chord[] = [
  { letter: 0, acc: 0, attr: 0 }, { letter: 1, acc: 0, attr: 1 }, { letter: 2, acc: 0, attr: 1 }, { letter: 3, acc: 0, attr: 0 },
  { letter: 4, acc: 0, attr: 0 }, { letter: 5, acc: 0, attr: 1 }, { letter: 6, acc: 0, attr: 2 },
];
const PIANO: number[][][] = table.piano;
/** Piano part: 5 semitones from the root (%12), 0x7F = empty. */
export const chordPiano = (c: Chord): number[] => PIANO[pitchClass(c)]?.[c.attr] ?? [MUTE, MUTE, MUTE, MUTE, MUTE];
const ENTRY = 13; // slot_id + rhy_chord_buf_t { key, guitar_notes[6], piano_semitones[5] }

/** App wire notes are absolute MIDI pitches, strings 1 → 6; workbook frets remain 6 → 1. */
export function chordMidi(c: Chord): number[] {
  const shape = chordShape(c);
  return [64, 59, 55, 50, 45, 40].map((open, i) => {
    const fret = shape[5 - i] ?? MUTE;
    return fret === MUTE ? MUTE : open + fret;
  });
}
export type ChordSlot = { entry: number[]; chord: Chord | null };
export const CHORD_SLOTS = 14;
export function chordEntry(slot: number, chord: Chord, key = 0): number[] {
  if (!Number.isInteger(slot) || slot < 0 || slot >= CHORD_SLOTS) throw new Error('一键和弦槽位必须为 0~13');
  // All 14 keys in the App capture are 0, even Dm/Em: preserve device key rather than infer root.
  return [slot, key, ...chordMidi(chord), ...chordPiano(chord)];
}
export function defaultChordSlots(): ChordSlot[] {
  return Array.from({ length: CHORD_SLOTS }, (_, slot) => {
    const chord = DEFAULT_CHORDS[slot % CHORD_FRETS] ?? { letter: 0, acc: 0, attr: 0 };
    return { entry: chordEntry(slot, chord), chord: { ...chord } };
  });
}
export function chordSlotSet(slot: number, chord: Chord): Command {
  return { cmd: 0x80, payload: new Uint8Array([0, 1, ...chordEntry(slot, chord)]) };
}
/** Explicit slot IDs avoid the firmware-dependent FF full-table shortcut. */
export const CHORD_RULES_GET: Command = { cmd: 0x81, payload: new Uint8Array([0, 14, ...Array.from({length:14}, (_, i) => i)]), read: true };
export const CHORD_MODE_GET: Command = { cmd: 0x83, payload: new Uint8Array([0]), read: true };
export function chordModeSet(mode: number): Command {
  if (mode !== 0 && mode !== 1) throw new Error('一键和弦模式必须为基础或高级');
  return { cmd: 0x82, payload: new Uint8Array([0, mode]) };
}
export function parseChordMode(payload: ArrayLike<number>): number | null {
  if (payload.length !== 2 || payload[0] !== 0) return null;
  const mode = payload[1];
  return mode === 0 || mode === 1 ? mode : null;
}
export const CHORD_REFRESH: Command = { cmd: 0x84, payload: new Uint8Array([0, 0]) };
/** Basic pairs slot k with k+7; advanced edits one half only. Never synthesize unread neighbours. */
export function updateChordSlots(current: ChordSlot[], slot: number, chord: Chord, mode: number): ChordSlot[] {
  if (current.length !== CHORD_SLOTS || !Number.isInteger(slot) || slot < 0 || slot >= CHORD_SLOTS) throw new Error('请先完整读取14个和弦槽位');
  return current.map((old, i) => i === slot || (mode === 0 && i % 7 === slot % 7)
    ? { entry: chordEntry(i, chord, old.entry[1] ?? 0), chord: { ...chord } }
    : { entry: [...old.entry], chord: old.chord });
}
export function chordTableWrite(slots: ChordSlot[]): Command[] {
  if (slots.length !== CHORD_SLOTS || slots.some((s, i) => s.entry.length !== ENTRY || s.entry[0] !== i)) throw new Error('和弦表必须包含14个完整槽位');
  return [{ cmd: 0x80, payload: new Uint8Array([0, CHORD_SLOTS, ...slots.flatMap(s => s.entry)]) }, CHORD_REFRESH];
}
export function chordSlotWrite(slot: number, chord: Chord): Command[] {
  return chordTableWrite(updateChordSlots(defaultChordSlots(), slot, chord, 0));
}
const PC_LETTER: Chord[] = [0, 0, 1, 1, 2, 3, 3, 4, 4, 5, 5, 6].map((letter, pc) => ({ letter, acc: pc - (LETTER_PC[letter] ?? 0), attr: 0 }));
function identifyChord(entry: number[]): Chord | null {
  const notes = entry.slice(2, 8).join(',');
  const piano = entry.slice(8, 13).join(',');
  // App voicings may differ from the workbook: use all five piano pitch classes to identify root/attribute.
  let fallback: Chord | null = null;
  for (const base of PC_LETTER) for (let attr = 0; attr < CHORD_ATTRS.length; attr++) {
    const c = { ...base, attr };
    if (chordPiano(c).join(',') !== piano) continue;
    if (chordMidi(c).join(',') === notes) return c;
    fallback ??= c;
  }
  return fallback;
}
export function parseChordSlots(payload: ArrayLike<number>): ChordSlot[] | null {
  const count = payload[1];
  if (payload[0] !== 0 || count !== CHORD_SLOTS || payload.length !== 2 + count * ENTRY) return null;
  const result: ChordSlot[] = [];
  const seen = new Set<number>();
  for (let i = 0; i < count; i++) {
    const entry = Array.from({length:ENTRY}, (_, j) => payload[2 + i * ENTRY + j] ?? MUTE);
    const slot = entry[0];
    if (slot === undefined || slot >= CHORD_SLOTS || seen.has(slot)) return null;
    seen.add(slot); result[slot] = { entry, chord: identifyChord(entry) };
  }
  return result;
}
export function parseChordRules(payload: ArrayLike<number>): Chord[] | null {
  const slots = parseChordSlots(payload);
  return slots ? slots.map((s, i) => s.chord ?? DEFAULT_CHORDS[i % 7] ?? {letter:0,acc:0,attr:0}) : null;
}
