// Deterministic, seedable PRNG utilities used by the MIDI generator.
// Same seed -> exactly the same phrase, so a single item can be re-rolled
// by only changing its own seed.

export function hashString(input: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

export class Rng {
  private state: number;

  constructor(seed: number) {
    this.state = seed >>> 0 || 1;
  }

  /** [0, 1) */
  next(): number {
    let t = (this.state += 0x6d2b79f5) >>> 0;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  /** integer in [min, max] inclusive */
  int(min: number, max: number): number {
    return min + Math.floor(this.next() * (max - min + 1));
  }

  /** float in [min, max) */
  float(min: number, max: number): number {
    return min + this.next() * (max - min);
  }

  bool(prob = 0.5): boolean {
    return this.next() < prob;
  }

  pick<T>(items: readonly T[]): T {
    return items[Math.floor(this.next() * items.length)]!;
  }

  /** Box-Muller normal sample. */
  gaussian(mean: number, stdDev: number): number {
    const u1 = Math.max(this.next(), 1e-9);
    const u2 = this.next();
    const z = Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
    return mean + z * stdDev;
  }

  /**
   * Sample inside [min, max] biased strongly toward the centre
   * ((min + max) / 2), truncated to the range and rounded.
   */
  centeredInt(min: number, max: number): number {
    const mean = (min + max) / 2;
    const sd = (max - min) / 6;
    for (let attempt = 0; attempt < 12; attempt++) {
      const v = Math.round(this.gaussian(mean, sd));
      if (v >= min && v <= max) return v;
    }
    return Math.round(mean);
  }
}
