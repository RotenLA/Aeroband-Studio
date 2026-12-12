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

/** CMD_OCC_SET_CHORD_TABLE 0x80: inst_id 0, count 1, then one oneclick_chord_slot_t (15 bytes). */
export function chordSlotSet(slot: number, chord: Chord): Command {
  if (!Number.isInteger(slot) || slot < 0 || slot >= CHORD_FRETS) throw new Error('一键和弦品位必须为 1~7');
  const out = new Uint8Array(2 + ENTRY);
  out[0] = 0; // inst_id OCC_ID_0
  out[1] = 1; // count
  out[2] = slot;
  out[3] = pitchClass(chord);
  // Firmware and workbook both use strings 6 → 1. Piano uses the same pitch-class group.
  out.set(chordShape(chord), 4);
  out.set(chordPiano(chord), 10);
  return { cmd: 0x80, payload: out };
}
/** CMD_OCC_GET_CHORD_TABLE 0x81: count 0xFF reads the whole table. */
export const CHORD_RULES_GET: Command = { cmd: 0x81, payload: new Uint8Array([0, 0xff, ...new Array<number>(14).fill(0)]), read: true };
/** CMD_OCC_REFRESH 0x84, kid 0 = all. */
export const CHORD_REFRESH: Command = { cmd: 0x84, payload: new Uint8Array([0, 0]) };

/** Existing “填入第 X 品” action writes only that slot, then refreshes through the shared ACK queue. */
export function chordSlotWrite(slot: number, chord: Chord): Command[] {
  return [chordSlotSet(slot, chord), CHORD_REFRESH];
}

const PC_LETTER: Chord[] = [0, 0, 1, 1, 2, 3, 3, 4, 4, 5, 5, 6].map((letter, pc) => ({ letter, acc: pc - (LETTER_PC[letter] ?? 0), attr: 0 }));
const norm = (f: number) => (f === 0 ? 0 : f >= MUTE ? MUTE : f);
/** Reply inst, count, entries… → chords for frets 1~7; unknown entries keep the default chord of that fret. */
export function parseChordRules(payload: ArrayLike<number>): Chord[] | null {
  const count = payload[1];
  if (payload.length < 2 || count === undefined || count === 0 || payload.length < 2 + count * ENTRY) return null;
  const chords = DEFAULT_CHORDS.map(c => ({ ...c }));
  let found = false;
  for (let i = 0; i < count; i++) {
    const o = 2 + i * ENTRY, slot = payload[o] ?? 0xff, key = payload[o + 1] ?? 0;
    if (slot >= CHORD_FRETS || key > 11) continue;
    const shape = Array.from({ length: 6 }, (_, s) => norm(payload[o + 2 + s] ?? 0)).join(',');
    const piano = Array.from({ length: 5 }, (_, s) => payload[o + 8 + s] ?? MUTE).join(',');
    let a = SHAPES[key]?.findIndex(sh => sh.map(norm).join(',') === shape) ?? -1;
    if (a < 0) a = PIANO[key]?.findIndex(pi => pi.join(',') === piano) ?? -1;
    const base = PC_LETTER[key];
    if (a >= 0 && base) { chords[slot] = { ...base, attr: a }; found = true; }
  }
  return found ? chords : null;
}
