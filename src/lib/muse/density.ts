// Tempo-aware density control.
//
// At high BPM a fixed 16th-note grid turns every part into a wall of notes
// (16 notes/s at 240 BPM). Instead of deleting notes after the fact we scale
// the *grid* and the ornament probabilities before generation, so the rhythmic
// skeleton survives while the filler thins out.

export interface Density {
  /** 0 = untouched, 1 = light, 2 = medium, 3 = heavy */
  tier: 0 | 1 | 2 | 3;
  /** multiplier for ghost / offbeat / fill probabilities */
  ornamentScale: number;
  /** added to legato ratios so lines push forward instead of chattering */
  legatoLift: number;
  /** group size used when thinning a 16-step mask */
  maskThin: number;
  /** multiplier applied to the per-bar onset budget (realtime complexity) */
  onsetScale?: number;
}

export function densityFor(bpm: number): Density {
  if (bpm < 130) return { tier: 0, ornamentScale: 1, legatoLift: 0, maskThin: 1 };
  if (bpm < 155) return { tier: 1, ornamentScale: 0.75, legatoLift: 0.03, maskThin: 1 };
  if (bpm < 175) return { tier: 2, ornamentScale: 0.5, legatoLift: 0.06, maskThin: 2 };
  if (bpm < 210) return { tier: 2, ornamentScale: 0.35, legatoLift: 0.09, maskThin: 2 };
  return { tier: 3, ornamentScale: 0.25, legatoLift: 0.12, maskThin: 4 };
}

/**
 * Push a density one or more tiers further. Used by parts whose grids are the
 * first to sound rushed (strummed guitar), so they thin out a tier earlier
 * than the rest of the band.
 */
/**
 * Strummed / picked guitar is the busiest grid in the band. Treating it as ~20%
 * faster than it really is moves its thinning thresholds down to roughly
 * 110 / 130 / 155 BPM instead of 130 / 155 / 175.
 */
export const GUITAR_TEMPO_BIAS = 1.2;

/**
 * Keyboard / bass get a much lighter version of the same treatment: treated as
 * ~8% faster, so their thresholds move to roughly 120 / 143 / 162 BPM.
 */
export const KEYS_TEMPO_BIAS = 1.08;

export function bumpTier(d: Density, n = 1): Density {
  const tier = Math.max(0, Math.min(3, d.tier + n)) as 0 | 1 | 2 | 3;
  if (tier === d.tier) return d;
  const ref = densityFor([110, 145, 190, 230][tier]!);
  return {
    ...d,
    tier,
    maskThin: ref.maskThin,
    legatoLift: Math.max(d.legatoLift, ref.legatoLift),
    ornamentScale: Math.min(d.ornamentScale, ref.ornamentScale),
  };
}

/**
 * Thin a reference-library pattern (16th grid) down to what the tempo can
 * actually carry. Tier 1 drops the weakest 16th offbeats; tier 2+ merges the
 * grid onto 8ths, keeping the louder step of each pair so syncopation
 * survives, and stretches the surviving notes over the gap that opens up.
 */
export function thinLibSteps<T extends { step: number; len: number; vel: number }>(
  ev: T[],
  div: number,
  d: Density,
): { div: number; ev: T[] } {
  if (d.tier === 0 || !ev.length) return { div, ev };
  const target = scaleDiv(div, d);
  const factor = Math.max(1, Math.round(div / target));

  // group by step (chords / multi-voice hits share one step)
  const byStep = new Map<number, T[]>();
  for (const e of ev) {
    const arr = byStep.get(e.step) ?? [];
    arr.push(e);
    byStep.set(e.step, arr);
  }
  const steps = [...byStep.keys()].sort((a, b) => a - b);
  const peak = (s: number) => byStep.get(s)!.reduce((m, e) => Math.max(m, e.vel), 0);

  let keep: number[];
  let newStepOf: (s: number) => number;

  if (factor > 1) {
    // one survivor per target step: the loudest source step in the bucket
    const best = new Map<number, number>();
    for (const s of steps) {
      const b = Math.floor(s / factor);
      const cur = best.get(b);
      if (cur === undefined || peak(s) > peak(cur)) best.set(b, s);
    }
    keep = [...best.values()].sort((a, b) => a - b);
    newStepOf = (s) => Math.floor(s / factor);
  } else {
    // tier 1: drop the weakest ~35% of the offbeat 16ths
    const offs = steps.filter((s) => s % 2 === 1);
    const vels = offs.map(peak).sort((a, b) => a - b);
    const cut = vels.length ? vels[Math.floor(vels.length * 0.35)]! : 0;
    keep = steps.filter((s) => s % 2 === 0 || peak(s) > cut);
    newStepOf = (s) => s;
  }

  const out: T[] = [];
  for (let i = 0; i < keep.length; i++) {
    const s = keep[i]!;
    const ns = newStepOf(s);
    const nextNs = i + 1 < keep.length ? newStepOf(keep[i + 1]!) : ns + Math.max(1, factor);
    const gap = Math.max(1, nextNs - ns);
    for (const e of byStep.get(s)!) {
      const scaled = Math.max(1, Math.round(e.len / factor));
      out.push({ ...e, step: ns, len: Math.max(scaled, Math.min(gap, factor > 1 ? gap : scaled)) });
    }
  }
  out.sort((a, b) => a.step - b.step);
  return { div: factor > 1 ? target : div, ev: out };
}


/**
 * Effective pulse rate. In 6/8 the generators treat the EIGHTH note as the
 * beat while the tempo meta event is still quarter = bpm, so the grid ticks
 * twice as fast as the number suggests. Density decisions must use this,
 * otherwise every compound-metre phrase lands one or two tiers too dense.
 */
export function pulseBpm(bpm: number, den: number): number {
  return den === 8 ? bpm * 2 : bpm;
}

/** Compound metre: the beat is already an eighth, so never subdivide past 2. */
export function compoundDiv(div: number, den: number): number {
  return den === 8 ? Math.min(div, 2) : div;
}

/**
 * Reduce a subdivision count. 16ths collapse to 8ths from tier 2 on;
 * eighth-note grids only collapse at tier 3 and only where asked for
 * (bass lines, where the machine-gun effect is worst).
 */
export function scaleDiv(div: number, d: Density, reduceEighths = false): number {
  if (d.tier <= 1) return div;
  if (div >= 4) return 2;
  if (div === 3) return d.tier >= 3 ? 1 : 3;
  if (div === 2 && d.tier >= 3 && reduceEighths) return 1;
  return div;
}

/**
 * Safety net for the long tail of probabilistic generation: the most onsets a
 * single bar may contain before capDensity() starts pruning ornaments.
 */
export function maxOnsetsPerBar(d: Density, num: number, den: number): number {
  const perBeat = [4.5, 3.6, 2.8, 2.2][d.tier]!;
  const scale = (den === 8 ? 0.5 : 1) * (d.onsetScale ?? 1);
  return Math.max(3, Math.ceil(perBeat * num * scale));
}

/** Realtime overrides: complexity 0..1 (0.5 = the batch-generator default). */
export interface DensityMod {
  complexity?: number;
}

/**
 * Density for a phrase, optionally biased by the realtime complexity fader.
 * High complexity walks the tempo tier back (keeping 16ths alive), low
 * complexity pushes it forward and strips ornaments.
 */
export function densityWith(
  bpm: number,
  den: number,
  mod?: DensityMod,
  /**
   * Per-part tempo bias: the part is treated as if it were running this much
   * faster, so its tiers kick in earlier. Guitar uses GUITAR_TEMPO_BIAS.
   */
  tempoBias = 1,
): Density {
  const base = densityFor(pulseBpm(bpm, den) * tempoBias);
  const c = mod?.complexity;
  if (c === undefined) return base;
  const shift = c >= 0.8 ? -1 : c >= 0.6 ? 0 : c >= 0.4 ? 0 : c >= 0.2 ? 1 : 2;
  const tier = Math.max(0, Math.min(3, base.tier + shift)) as 0 | 1 | 2 | 3;
  const ref = densityFor([110, 145, 190, 230][tier]!);
  return {
    tier,
    ornamentScale: Math.max(0.05, ref.ornamentScale * (0.35 + 1.3 * c)),
    legatoLift: ref.legatoLift,
    maskThin: ref.maskThin,
    onsetScale: 0.55 + 0.9 * c,
  };
}



/** Keep the first onset of every `maskThin` steps of a 16-step mask. */
export function thinMask(mask: number[] | null, d: Density): number[] | null {
  if (!mask || d.maskThin <= 1) return mask;
  const out = mask.map(() => 0);
  for (let g = 0; g < mask.length; g += d.maskThin) {
    for (let i = g; i < Math.min(mask.length, g + d.maskThin); i++) {
      if (mask[i] === 1) {
        out[i] = 1;
        break;
      }
    }
  }
  return out;
}

/** Swing flattens towards straight at high tempi. */
export function scaleSwing(swing: number, d: Density): number {
  if (swing <= 0 || d.tier < 2) return swing;
  return 0.5 + (swing - 0.5) * (d.tier >= 3 ? 0.4 : 0.65);
}

export const ornament = (p: number, d: Density) => Math.max(0, Math.min(1, p * d.ornamentScale));
export const legato = (l: number, d: Density) => Math.min(0.98, l + d.legatoLift);
