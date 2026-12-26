/**
 * Compact drum grammar distilled from the supplied Addictive Drums grooves.
 *
 * Source notes are classified by kit role before analysis, so none of the
 * Addictive Drums pitches leak into generated files.  These masks only encode
 * positions.  Straight masks use four 16th-note slots per quarter; compound
 * masks use two slots per written eighth-note beat (12 slots in 6/8).
 */

export interface DrumPattern {
  kick: readonly number[];
  snare: readonly number[];
  time: readonly number[];
  open: readonly number[];
  ghosts?: readonly number[];
}

interface StyleGrammar {
  main: readonly DrumPattern[];
  chorus: readonly DrumPattern[];
  compound: readonly DrumPattern[];
  fillStarts: readonly number[];
}

const p = (
  kick: number[],
  snare: number[],
  time: number[],
  open: number[] = [],
  ghosts: number[] = [],
): DrumPattern => ({ kick, snare, time, open, ghosts });

const EIGHTS = [0, 2, 4, 6, 8, 10, 12, 14];
const SIXTEENTHS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15];
const QUARTERS = [0, 4, 8, 12];
const COMPOUND = [0, 2, 4, 6, 8, 10];

export const DRUM_GRAMMAR: Record<string, StyleGrammar> = {
  pop: {
    main: [
      p([0, 8, 10], [4, 12], EIGHTS, [14]),
      p([0, 7, 8, 14], [4, 12], EIGHTS, [6, 14], [11]),
      p([0, 6, 8, 11], [4, 12], EIGHTS, [14]),
      p([0, 8, 10, 15], [4, 12], EIGHTS, [14], [11]),
    ],
    chorus: [
      p([0, 3, 7, 8, 10, 14], [4, 12], EIGHTS, [6, 14]),
      p([0, 6, 8, 10, 13, 15], [4, 12], EIGHTS, [14]),
      p([0, 4, 7, 8, 11, 14], [4, 12], SIXTEENTHS, [6, 14]),
    ],
    compound: [
      p([0, 5, 6, 10], [3, 9], COMPOUND, [10]),
      p([0, 4, 6, 11], [3, 9], COMPOUND, [5, 11]),
    ],
    fillStarts: [0.5, 0.75, 0.75],
  },
  folk: {
    main: [
      p([0, 8], [4, 12], EIGHTS),
      p([0, 6, 8], [4, 12], EIGHTS, [14]),
      p([0, 8, 11], [4, 12], QUARTERS, [14]),
    ],
    chorus: [p([0, 4, 8, 12], [4, 12], EIGHTS, [14]), p([0, 6, 8, 14], [4, 12], EIGHTS, [6, 14])],
    compound: [p([0, 6], [3, 9], COMPOUND), p([0, 4, 6, 10], [3, 9], COMPOUND, [11])],
    fillStarts: [0.5, 0.75, 0.75, 0.75],
  },
  rock: {
    main: [
      p([0, 3, 7, 8, 11, 15], [4, 12], EIGHTS, [14]),
      p([0, 6, 8, 10, 14], [4, 12], EIGHTS, [6, 14]),
      p([0, 4, 7, 8, 11, 14], [4, 12], EIGHTS, [14]),
      p([0, 3, 8, 10, 15], [4, 12], EIGHTS, [6, 14], [11]),
    ],
    chorus: [
      p([0, 3, 4, 7, 8, 10, 12, 15], [4, 12], EIGHTS, [6, 14]),
      p([0, 2, 6, 8, 10, 14, 15], [4, 12], SIXTEENTHS, [6, 14]),
      p([0, 4, 7, 8, 11, 12, 14], [4, 12], EIGHTS, [14]),
    ],
    compound: [
      p([0, 4, 6, 10, 11], [3, 9], COMPOUND, [5, 11]),
      p([0, 5, 6, 8, 10], [3, 9], COMPOUND, [11]),
    ],
    fillStarts: [0.5, 0.5, 0.75],
  },
  funk: {
    main: [
      p([0, 2, 7, 10, 13], [4, 12], SIXTEENTHS, [6, 14], [3, 6, 11, 15]),
      p([0, 6, 10, 14], [4, 12], SIXTEENTHS, [7, 15], [3, 9, 11]),
      p([0, 3, 7, 10, 13, 15], [4, 12], SIXTEENTHS, [6, 14], [2, 11]),
    ],
    chorus: [
      p([0, 2, 6, 8, 10, 13, 15], [4, 12], SIXTEENTHS, [7, 14], [3, 9, 11]),
      p([0, 3, 6, 10, 12, 14], [4, 12], SIXTEENTHS, [6, 15], [2, 7, 11]),
    ],
    compound: [p([0, 2, 5, 6, 8, 11], [3, 9], [0, 1, 2, 4, 6, 7, 8, 10], [5, 11], [4, 7])],
    fillStarts: [0.5, 0.75, 0.75],
  },
  jazz: {
    main: [
      p([0, 10], [4, 12], [0, 3, 4, 7, 8, 11, 12, 15], [], [6, 14]),
      p([0, 7, 14], [4, 12], [0, 3, 4, 7, 8, 11, 12, 15], [], [2, 10]),
      p([0, 11], [4, 12], [0, 3, 4, 7, 8, 11, 12, 15], [], [6, 9, 14]),
    ],
    chorus: [p([0, 6, 10, 14], [4, 12], [0, 3, 4, 7, 8, 11, 12, 15], [], [2, 9, 15])],
    compound: [p([0, 5, 8], [3, 9], [0, 2, 3, 5, 6, 8, 9, 11], [], [4, 10])],
    fillStarts: [0.5, 0.75, 0.75],
  },
  blues: {
    main: [
      p([0, 6, 8, 14], [4, 12], [0, 3, 4, 7, 8, 11, 12, 15], [15]),
      p([0, 3, 7, 8, 11, 15], [4, 12], [0, 3, 4, 7, 8, 11, 12, 15], [], [10]),
    ],
    chorus: [p([0, 3, 7, 8, 11, 14, 15], [4, 12], [0, 3, 4, 7, 8, 11, 12, 15], [15])],
    compound: [
      p([0, 4, 6, 10], [3, 9], [0, 2, 3, 5, 6, 8, 9, 11], [11]),
      p([0, 5, 6, 11], [3, 9], COMPOUND, [5, 11]),
    ],
    fillStarts: [0.5, 0.75, 0.75],
  },
  edm: {
    main: [
      p(QUARTERS, [4, 12], EIGHTS, [6, 14]),
      p(QUARTERS, [4, 12], SIXTEENTHS, [7, 15]),
      p([0, 4, 8, 10, 12], [4, 12], EIGHTS, [6, 14]),
    ],
    chorus: [
      p(QUARTERS, [4, 12], SIXTEENTHS, [3, 7, 11, 15]),
      p([0, 4, 8, 10, 12, 14], [4, 12], SIXTEENTHS, [7, 15]),
    ],
    compound: [p([0, 3, 6, 9], [3, 9], COMPOUND, [5, 11])],
    fillStarts: [0.5, 0.5, 0.75],
  },
  world: {
    main: [
      p([0, 6, 8, 14], [4, 12], EIGHTS, [7, 15]),
      p([0, 3, 7, 8, 11, 14], [4, 12], [0, 3, 6, 8, 10, 13], [15]),
      p([0, 4, 8, 12], [3, 6, 11, 14], EIGHTS, [7, 15]),
    ],
    chorus: [
      p([0, 3, 6, 8, 10, 14], [4, 12], SIXTEENTHS, [7, 15]),
      p([0, 6, 8, 14], [3, 6, 11, 14], EIGHTS, [15]),
    ],
    compound: [
      p([0, 4, 6, 10], [3, 9], [0, 2, 4, 6, 8, 10], [5, 11]),
      p([0, 2, 5, 6, 8, 11], [3, 9], [0, 3, 6, 9], [11]),
    ],
    fillStarts: [0.5, 0.75, 0.75],
  },
};

/** Project a reference mask onto the current metre without stretching 4/4. */
export function patternFor(
  styleId: string,
  section: "main" | "bridge" | "chorus" | "outro",
  variant: number,
  num: number,
  den: number,
): DrumPattern {
  const grammar = DRUM_GRAMMAR[styleId] ?? DRUM_GRAMMAR["pop"];
  if (!grammar) return p([0], [], [0]);
  const bank = den === 8 ? grammar.compound : section === "chorus" ? grammar.chorus : grammar.main;
  const source = bank[((variant % bank.length) + bank.length) % bank.length] ?? bank[0];
  if (!source) return p([0], [], [0]);
  const sourceLength = den === 8 ? 12 : 16;
  const targetLength = num * (den === 8 ? 2 : 4);
  const project = (mask: readonly number[]) => {
    const out = new Set<number>();
    for (let offset = 0; offset < targetLength; offset += sourceLength) {
      for (const step of mask) {
        const projected = offset + step;
        if (projected < targetLength) out.add(projected);
      }
    }
    return [...out];
  };
  return {
    kick: project(source.kick),
    snare: project(source.snare),
    time: project(source.time),
    open: project(source.open),
    ghosts: project(source.ghosts ?? []),
  };
}

export function fillStartFor(styleId: string, variant: number): number {
  const starts = DRUM_GRAMMAR[styleId]?.fillStarts ?? [0.5, 0.75];
  return starts[((variant % starts.length) + starts.length) % starts.length] ?? 0.75;
}
