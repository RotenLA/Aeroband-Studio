// AG2 string velocity packet: "RAPR" + 50 × uint16 LE + "RPAR" (108 bytes).
// P01 MIDI delay, P02 pluck sensitivity, P03 noise mask (0 = on), then 6 strings × [X1, Y2, Y3, Y4, Xmax, Mode].
export const PARAM_COUNT = 50;
export const STRING_COUNT = 6;
export const CURVE_START = 3;
export const X1_MAX = 31;
export const XMAX_MIN = 20, XMAX_MAX = 180;

export type StringCurve = { x1: number; y: [number, number, number]; xmax: number; custom: boolean };
export type Ag2Params = { midiDelay: number; pluck: number; noiseMask: boolean; strings: StringCurve[] };

/** Endpoints are fixed by firmware at (X1, 0) and (Xmax, 127); presets shape only the three middle points. */
export const CURVE_PRESETS = [
  { id: 'line', label: 'Line', y: [32, 64, 96], note: '线性：力度与输出 1:1 对应，最真实的右手力度。' },
  { id: 'soft', label: 'Soft', y: [56, 92, 114], note: '轻柔：轻弹即有充足力度，适合速弹、点弦或手劲偏小。' },
  { id: 'hard', label: 'Hard', y: [14, 36, 72], note: '硬朗：轻弹保持弱音，需重击才到满力度，强弱层次更大。' },
  { id: 's', label: 'S-Curve', y: [16, 64, 112], note: 'S 型：弱端防误触、强端平缓封顶，中段线性，最稳定的常规手感。' },
  { id: 'rs', label: 'Reverse S', y: [48, 64, 80], note: '反向 S：两端灵敏、中段平缓，中等力度更容易保持一致。' },
] as const;

export const defaultCurve = (): StringCurve => ({ x1: 0, y: [32, 64, 96], xmax: 127, custom: false });
export const defaultParams = (): Ag2Params => ({ midiDelay: 10, pluck: 80, noiseMask: true, strings: Array.from({ length: STRING_COUNT }, defaultCurve) });

/** X positions of the five control points, scaled by Xmax exactly like the reference tool. */
export function curveXs(c: StringCurve): number[] {
  const xmax = Math.max(c.xmax, XMAX_MIN);
  return [c.x1, 32, 64, 96].map(x => Math.round(x * xmax / 127)).concat(xmax);
}
export const curveYs = (c: StringCurve) => [0, ...c.y, 127];

/** Piecewise cubic Hermite through the points: one-sided end slopes, central differences inside. */
export function hermite(points: [number, number][], steps = 16): [number, number][] {
  if (points.length < 2) return points;
  const slope = (a: [number, number], b: [number, number]) => Math.abs(b[0] - a[0]) > 1e-9 ? (b[1] - a[1]) / (b[0] - a[0]) : 0;
  const t: number[] = points.map((_, i) => {
    const prev = points[Math.max(0, i - 1)]!, next = points[Math.min(points.length - 1, i + 1)]!;
    return slope(prev, next);
  });
  const out: [number, number][] = [];
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[i]!, p1 = points[i + 1]!, dx = p1[0] - p0[0];
    for (let s = 0; s < steps; s++) {
      const u = s / steps, u2 = u * u, u3 = u2 * u;
      out.push([p0[0] + dx * u, (2 * u3 - 3 * u2 + 1) * p0[1] + (u3 - 2 * u2 + u) * dx * t[i]! + (-2 * u3 + 3 * u2) * p1[1] + (u3 - u2) * dx * t[i + 1]!]);
    }
  }
  out.push(points[points.length - 1]!);
  return out;
}

export function paramList(p: Ag2Params): number[] {
  const v = new Array<number>(PARAM_COUNT).fill(0);
  v[0] = p.midiDelay; v[1] = p.pluck; v[2] = p.noiseMask ? 0 : 1;
  p.strings.forEach((c, i) => { v.splice(CURVE_START + i * 6, 6, c.x1, c.y[0], c.y[1], c.y[2], c.xmax, c.custom ? 1 : 0); });
  return v;
}

export function buildPacket(p: Ag2Params): Uint8Array {
  const v = paramList(p);
  v.forEach((x, i) => { if (!Number.isInteger(x) || x < 0 || x > 0xffff) throw new Error(`参数 ${i + 1} 超出范围`); });
  p.strings.forEach((c, i) => {
    if (c.x1 > X1_MAX) throw new Error(`${i + 1} 弦起点超出 0~${X1_MAX}`);
    if (c.xmax < XMAX_MIN || c.xmax > XMAX_MAX) throw new Error(`${i + 1} 弦 Xmax 超出 ${XMAX_MIN}~${XMAX_MAX}`);
    if (c.y.some(y => y > 127)) throw new Error(`${i + 1} 弦曲线值超出 0~127`);
  });
  const out = new Uint8Array(108);
  out.set([0x52, 0x41, 0x50, 0x52], 0);
  v.forEach((x, i) => { out[4 + i * 2] = x & 0xff; out[5 + i * 2] = x >> 8; });
  out.set([0x52, 0x50, 0x41, 0x52], 104);
  return out;
}
