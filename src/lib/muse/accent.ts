// Metric accent grid.
//
// Velocity used to be "metric weight of the beat + random jitter", which makes
// every subdivision inside a beat sound equally important. Real players think
// in a hierarchy: bar downbeat > beat head > eighth off-beat > sixteenth
// off-beat > thirty-second. This module turns a tick into that hierarchy level
// (0..1) so the generators can derive a velocity base from it and only add a
// few points of micro-variation on top.

export interface AccentOpts {
  beatTicks: number;
  barTicks: number;
  num: number;
  den: number;
  styleId: string;
}

/** Beat-head strength inside a bar (simple and compound meters). */
export function beatLevel(beatIndex: number, num: number, den: number): number {
  if (den === 8) {
    // compound: the head of every group of three carries the beat
    const inGroup = beatIndex % 3;
    if (inGroup === 0) return beatIndex === 0 ? 1 : 0.88;
    return inGroup === 2 ? 0.66 : 0.58;
  }
  if (beatIndex === 0) return 1;
  if (num === 2) return 0.74;
  if (num === 3) return beatIndex === 1 ? 0.7 : 0.76;
  if (num === 4) return [1, 0.68, 0.86, 0.72][beatIndex] ?? 0.7;
  if (num === 5) return [1, 0.66, 0.82, 0.68, 0.74][beatIndex] ?? 0.7;
  if (num === 6) return [1, 0.64, 0.72, 0.86, 0.64, 0.74][beatIndex] ?? 0.7;
  return beatIndex % 2 === 0 ? 0.82 : 0.68;
}

/** Sub-beat depression: how much weaker a position inside the beat is. */
function subLevel(posInBeat: number, beatTicks: number): number {
  const r = posInBeat / beatTicks;
  const tol = 0.03;
  if (r <= tol || r >= 1 - tol) return 1;
  if (Math.abs(r - 0.5) <= tol) return 0.78; // the "and"
  if (Math.abs(r - 1 / 3) <= tol || Math.abs(r - 2 / 3) <= tol) return 0.74; // triplet
  if (Math.abs(r - 0.25) <= tol || Math.abs(r - 0.75) <= tol) return 0.66; // 16ths
  return 0.58; // 32nds and anything in between
}

/**
 * Per-style shaping of the hierarchy:
 *  - contrast: how far apart strong and weak are (EDM flat, jazz/funk wide)
 *  - offbeat:  extra lift for anything that is NOT on a beat head
 *  - backbeat: extra lift for beats 2 and 4 in simple 4/4-ish meters
 */
function profile(styleId: string) {
  switch (styleId) {
    case "edm":
      return { contrast: 0.85, offbeat: 0, backbeat: 0 };
    case "pop":
      return { contrast: 1.5, offbeat: 0.02, backbeat: 0.04 };
    case "folk":
      return { contrast: 1.55, offbeat: 0.01, backbeat: 0.02 };
    case "rock":
      return { contrast: 1.6, offbeat: 0.02, backbeat: 0.09 };
    case "funk":
      return { contrast: 1.9, offbeat: 0.1, backbeat: 0.06 };
    case "jazz":
      return { contrast: 1.75, offbeat: 0.09, backbeat: 0.05 };
    case "blues":
      return { contrast: 1.65, offbeat: 0.05, backbeat: 0.05 };
    case "world":
      return { contrast: 1.65, offbeat: 0.06, backbeat: 0.02 };
    default:
      return { contrast: 1.55, offbeat: 0.03, backbeat: 0.03 };
  }
}

/**
 * Hierarchy level of one tick, 0..1.15. `tick` may be absolute — it is folded
 * back into its bar internally.
 */
export function accentLevel(tick: number, o: AccentOpts): number {
  const pos = ((tick % o.barTicks) + o.barTicks) % o.barTicks;
  const beatIndex = Math.floor(pos / o.beatTicks);
  const posInBeat = pos - beatIndex * o.beatTicks;
  const p = profile(o.styleId);

  const head = beatLevel(beatIndex, o.num, o.den);
  const sub = subLevel(posInBeat, o.beatTicks);
  let level = head * sub;

  if (sub < 1) level += p.offbeat;
  if (o.den === 4 && sub === 1 && (beatIndex === 1 || beatIndex === 3)) level += p.backbeat;

  // pull the whole curve towards its mean by (1 - contrast)
  const mean = 0.8;
  level = mean + (level - mean) * p.contrast;

  // A wide contrast must not push the pulse itself into the weak bands: a
  // note on a beat head always stays at least "sub strong", the bar downbeat
  // always lands in the "strong" band.
  if (sub === 1) {
    const floorLvl = beatIndex === 0 ? 1.02 : 0.88;
    if (level < floorLvl) level = floorLvl;
  }
  return Math.max(0.18, Math.min(1.15, level));

}

// ------------------------------------------------------------------- tiers
// The source instruments only have ~24 dB of dynamic range, so a continuous
// velocity curve reads as "all the same". Instead the hierarchy is quantised
// into four clearly separated bands, with the contrast living mostly between
// STRONG and WEAK (SUB_STRONG deliberately occupies a narrow window so it is
// the rarest band).

export const VEL_TIERS = {
  weak: [30, 42],
  subWeak: [43, 63],
  subStrong: [64, 87],
  strong: [88, 106],
} as const;

export type VelTier = keyof typeof VEL_TIERS;

/** Which band a hierarchy level falls into. */
export function velTier(level: number): VelTier {
  if (level >= 1.0) return "strong";
  if (level >= 0.86) return "subStrong";
  if (level >= 0.55) return "subWeak";
  return "weak";
}

const TIER_WINDOW: Record<VelTier, [number, number]> = {
  weak: [0.18, 0.55],
  subWeak: [0.55, 0.86],
  subStrong: [0.86, 1.0],
  strong: [1.0, 1.15],
};

/** Map a hierarchy level onto its band, positioned inside the band. */
export function tierVelocity(level: number): number {
  const tier = velTier(level);
  const [lo, hi] = VEL_TIERS[tier];
  const [wlo, whi] = TIER_WINDOW[tier];
  const t = Math.max(0, Math.min(1, (level - wlo) / Math.max(1e-6, whi - wlo)));
  return lo + (hi - lo) * t;
}

/**
 * Velocity base from the accent grid, quantised into the four dynamic bands
 * (30..106). `floor`/`span` are optional trims: `floor` shifts the whole
 * result, `span` scales the distance from the band centre (1 = untouched).
 */
export function accentVelocity(
  tick: number,
  o: AccentOpts,
  floor = 0,
  span = 1,
): number {
  const v = tierVelocity(accentLevel(tick, o));
  const pivot = 68;
  return pivot + (v - pivot) * span + floor;
}

/**
 * Expand an existing velocity around a pivot — used by generators that build
 * their dynamics from hand-written deltas instead of the accent grid.
 */
export function expandVelocity(v: number, amount = 1.6, pivot = 74): number {
  return pivot + (v - pivot) * amount;
}


/**
 * Micro-timing, in ticks, applied on top of the grid (bipolar; callers that
 * must stay positive can clamp). Hi-hats/ride lean slightly early, back-beat
 * snares slightly late — the classic "pocket".
 */
export function microTiming(
  role: "cymbal" | "snare" | "kick" | "other",
  styleId: string,
  beatTicks: number,
): number {
  if (styleId === "edm") return 0;
  const unit = beatTicks / 96; // ~5 ticks at 480 PPQ
  switch (role) {
    case "cymbal":
      return -unit * (styleId === "funk" ? 1.4 : 1);
    case "snare":
      return unit * (styleId === "jazz" || styleId === "blues" ? 1.6 : 1.1);
    case "kick":
      return -unit * 0.4;
    default:
      return 0;
  }
}
