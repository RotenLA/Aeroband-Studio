// Phrase-level energy arc.
//
// Bars used to be independent draws, so a loop had no sense of length: every
// bar was equally busy and equally loud. A phrase arc gives the generators a
// slow curve over 2/4/8 bars — louder and busier towards the middle/end of the
// period, a small "breath" on the closing bar, and an occasional push figure
// right before the period repeats.

import type { Rng } from "./rng";

export interface Arc {
  /** Period length in bars. */
  period: number;
  /** 0..1 energy of a bar (already includes the closing breath). */
  energy(bar: number): number;
  /** Velocity delta in MIDI steps for a bar. */
  velDelta(bar: number): number;
  /** Multiplier applied to ornament / thickening probabilities. */
  densityScale(bar: number): number;
  /** True on the last bar of the period: leave space or push forward. */
  isTurn(bar: number): boolean;
  /** On a turn bar: "breathe" (fewer notes) or "push" (one extra figure). */
  turnMode(bar: number): "breathe" | "push";
}

export interface ArcOpts {
  /** Bars per period; 0/undefined picks 4 (or 2 for short phrases). */
  period?: number;
  /** Overall amplitude 0..1.5 (realtime complexity can widen this). */
  amount?: number;
}

/**
 * Deterministic arc. Only two RNG draws so callers keep their existing
 * sequences reasonably stable.
 */
export function makeArc(rng: Rng, totalBars: number, opts: ArcOpts = {}): Arc {
  const period = Math.max(1, opts.period ?? (totalBars <= 2 ? 2 : 4));
  const amount = Math.max(0, Math.min(1.5, opts.amount ?? 1));
  const phase = rng.float(0, 0.35);
  const pushBias = rng.float(0.35, 0.7);

  const raw = (bar: number) => {
    if (period <= 1) return 0.6;
    const i = ((bar % period) + period) % period;
    // rise across the period, then a dip on the closing bar
    const up = (i + phase) / period;
    const base = 0.42 + 0.5 * Math.sin(up * Math.PI * 0.9);
    const closing = i === period - 1 ? -0.14 : 0;
    return Math.max(0, Math.min(1, base + closing));
  };

  const turnMode = (bar: number): "breathe" | "push" => {
    const cycle = Math.floor(bar / period);
    // alternate deterministically, biased by the seed
    return (cycle % 2 === 0) === pushBias > 0.5 ? "push" : "breathe";
  };

  return {
    period,
    energy: raw,
    velDelta: (bar) => (raw(bar) - 0.6) * 12 * amount,
    densityScale: (bar) => {
      const e = raw(bar);
      const turn = ((bar % period) + period) % period === period - 1;
      const base = 0.72 + 0.55 * e;
      if (turn) return base * (turnMode(bar) === "breathe" ? 0.65 : 1.12);
      return base;
    },
    isTurn: (bar) => period > 1 && ((bar % period) + period) % period === period - 1,
    turnMode,
  };
}
