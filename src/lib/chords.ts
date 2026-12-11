// One-touch chords (semi-auto / auto mode): 7 chord frets, data from 和弦_音阶表.xlsx (src/config/chordTable.json).
// Wire: CMD_SC_SET_RULE_LIST 0x58 = inst 0, count, count × (trigger_set[6] + chord_buf[6]), strings 6 (low E) → 1.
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
/** Fingering, strings 6 → 1, 0x7F = muted. */
export const chordShape = (c: Chord): number[] => SHAPES[pitchClass(c)]?.[c.attr] ?? [MUTE, MUTE, MUTE, MUTE, MUTE, MUTE];
/** Default left hand: C major diatonic chords on frets 1~7. */
export const DEFAULT_CHORDS: Chord[] = [
  { letter: 0, acc: 0, attr: 0 }, { letter: 1, acc: 0, attr: 1 }, { letter: 2, acc: 0, attr: 1 }, { letter: 3, acc: 0, attr: 0 },
  { letter: 4, acc: 0, attr: 0 }, { letter: 5, acc: 0, attr: 1 }, { letter: 6, acc: 0, attr: 2 },
];
/** Fret k is triggered by fret k on strings 6 and 1 (as the firmware's default rules). */
const trigger = (fret: number) => [fret, 0, 0, 0, 0, fret];

export function chordRuleList(chords: Chord[]): Command {
  const list = chords.slice(0, CHORD_FRETS);
  const out = new Uint8Array(2 + list.length * 12);
  out[1] = list.length;
  list.forEach((c, i) => { out.set(trigger(i + 1), 2 + i * 12); out.set(chordShape(c), 8 + i * 12); });
  return { cmd: 0x58, payload: out };
}
export const CHORD_RULES_GET: Command = { cmd: 0x59, payload: new Uint8Array([0]), read: true };
export const CHORD_REFRESH: Command = { cmd: 0x5B, payload: new Uint8Array([0, 4]) };

const PC_LETTER: Chord[] = [0, 0, 1, 1, 2, 3, 3, 4, 4, 5, 5, 6].map((letter, pc) => ({ letter, acc: pc - (LETTER_PC[letter] ?? 0), attr: 0 }));
const norm = (f: number) => (f === 0 ? 0 : f >= MUTE ? MUTE : f);
/** Reply inst, count, rules… → chords for frets 1~7; unknown shapes keep the default chord of that fret. */
export function parseChordRules(payload: ArrayLike<number>): Chord[] | null {
  const count = payload[1];
  if (payload.length < 2 || count === undefined || payload.length < 2 + count * 12) return null;
  const chords = DEFAULT_CHORDS.map(c => ({ ...c }));
  let found = false;
  for (let i = 0; i < count; i++) {
    const o = 2 + i * 12, fret = payload[o] ?? 0;
    if (fret < 1 || fret > CHORD_FRETS) continue;
    const shape = Array.from({ length: 6 }, (_, s) => norm(payload[o + 6 + s] ?? 0)).join(',');
    for (let pc = 0; pc < 12; pc++) {
      const a = SHAPES[pc]?.findIndex(sh => sh.map(norm).join(',') === shape) ?? -1;
      const base = PC_LETTER[pc];
      if (a >= 0 && base) { chords[fret - 1] = { ...base, attr: a }; found = true; break; }
    }
  }
  return found ? chords : null;
}
