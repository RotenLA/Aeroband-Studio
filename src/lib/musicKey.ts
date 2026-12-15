/** Key (always natural major) and degree notation. Stored chords are C-relative: letter = degree, acc = offset from the key's natural note. */
import { CHORD_ATTRS, LETTERS, chordName, pitchClass, type Chord } from './chords';
export type MusicKey = { letter: number; acc: number };
export type Notation = 'degree' | 'chord';
export const C_KEY: MusicKey = { letter: 0, acc: 0 };
const LETTER_PC = [0, 2, 4, 5, 7, 9, 11];
export const MAJOR_STEPS = [0, 2, 4, 5, 7, 9, 11] as const;
const ACC_TEXT: Record<number, string> = { [-2]: 'bb', [-1]: 'b', 0: '', 1: '#', 2: '##' };
const wrap = (n: number) => ((n % 12) + 12) % 12;
const signed = (n: number) => { const v = wrap(n); return v > 6 ? v - 12 : v; };
export const keyPitch = (k: MusicKey) => wrap((LETTER_PC[k.letter] ?? 0) + k.acc);
export const keyName = (k: MusicKey) => `${LETTERS[k.letter] ?? 'C'}${ACC_TEXT[k.acc] ?? ''}`;
export const sameKey = (a: MusicKey, b: MusicKey) => keyPitch(a) === keyPitch(b);
/** Accidental the key's own scale puts on a letter (F in D major → +1). */
export function naturalAcc(key: MusicKey, letter: number): number {
  const degree = ((letter - key.letter) % 7 + 7) % 7;
  return signed(keyPitch(key) + (MAJOR_STEPS[degree] ?? 0) - (LETTER_PC[letter] ?? 0));
}
/** Respell outside ±2 accidentals by pitch class so a chord is always nameable. */
function spell(letter: number, acc: number, attr: number): Chord {
  if (acc >= -2 && acc <= 2) return { letter, acc, attr };
  const pc = wrap((LETTER_PC[letter] ?? 0) + acc);
  const l = LETTER_PC.findIndex(p => p === pc), near = l >= 0 ? l : LETTER_PC.findIndex(p => p === wrap(pc - 1));
  return { letter: near, acc: l >= 0 ? 0 : 1, attr };
}
/** Degree chord (C-relative) → sounding chord in the key. */
export function inKey(c: Chord, key: MusicKey): Chord {
  const letter = (key.letter + c.letter) % 7;
  return spell(letter, naturalAcc(key, letter) + c.acc, c.attr);
}
/** Sounding chord → degree chord (C-relative), the inverse of inKey. */
export function toDegree(c: Chord, key: MusicKey): Chord {
  const degree = ((c.letter - key.letter) % 7 + 7) % 7;
  return spell(degree, c.acc - naturalAcc(key, c.letter), c.attr);
}
const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII'];
const MINOR_ATTRS = new Set(['m', 'm7', 'm9', 'm11', 'm6', 'mM7', 'dim', 'dim7', 'm7b5']);
const ROMAN_ACC: Record<number, string> = { [-2]: '𝄫', [-1]: '♭', 0: '', 1: '♯', 2: '𝄪' };
/** Root and suffix for a degree chord in the chosen notation. */
export function chordLabel(degree: Chord, key: MusicKey, notation: Notation): { root: string; suffix: string } {
  if (notation === 'chord') {
    const name = chordName(inKey(degree, key));
    const root = name.match(/^[A-G](?:##|bb|#|b)?/)?.[0] ?? '';
    return { root, suffix: name.slice(root.length) };
  }
  const attr = CHORD_ATTRS[degree.attr] ?? 'Maj';
  const minor = MINOR_ATTRS.has(attr);
  const numeral = ROMAN[degree.letter] ?? 'I';
  return { root: `${ROMAN_ACC[degree.acc] ?? ''}${minor ? numeral.toLowerCase() : numeral}`, suffix: attr === 'Maj' || attr === 'm' ? '' : attr };
}
export const labelText = (c: Chord, key: MusicKey, notation: Notation) => { const l = chordLabel(c, key, notation); return l.root + l.suffix; };
/** Same sounding chord (pitch class + attribute), regardless of spelling. */
export const sameSound = (a: Chord | null | undefined, b: Chord | null | undefined) => !!a && !!b && pitchClass(a) === pitchClass(b) && a.attr === b.attr;
export const validKey = (k: unknown): k is MusicKey => { const v = k as MusicKey; return !!v && Number.isInteger(v.letter) && v.letter >= 0 && v.letter <= 6 && Number.isInteger(v.acc) && v.acc >= -2 && v.acc <= 2; };
