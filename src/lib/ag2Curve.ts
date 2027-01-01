// AG2_param2 1.0.3: OP0E SET1B/GET1C, target0, 100 parameter bytes + 28 padding.
import type { Command } from './protocol/xmos';
// P01 MIDI delay, P02 pluck sensitivity, P03 noise mask (1 = on), then 6 strings × [X1, Y2, Y3, Y4, Xmax, Mode].
export const PARAM_COUNT = 50;
export const STRING_COUNT = 6;
export const CURVE_START = 3;
export const X1_MAX = 31;
export const XMAX_MIN = 50, XMAX_MAX = 180;

export type StringCurve = { x1: number; y: [number, number, number]; xmax: number; custom: boolean };
export type Ag2Params = { midiDelay: number; pluck: number; noiseMask: boolean; strings: StringCurve[]; reserved?: number[] };
export type StringCurveShape = Pick<StringCurve, 'x1' | 'y' | 'xmax'>;
export type AdvancedCurvePreset = { id: 'beginner' | 'fingerstyle' | 'pick'; label: string; strings: readonly [StringCurveShape, StringCurveShape, StringCurveShape, StringCurveShape, StringCurveShape, StringCurveShape] };

/** Endpoints are fixed by firmware at (X1, 0) and (Xmax, 127); presets shape only the three middle points. */
export const CURVE_PRESETS = [
  { id: 'line', label: 'Line', y: [32, 64, 96], note: '线性：力度与输出 1:1 对应，最真实的右手力度。' },
  { id: 'soft', label: 'Soft', y: [56, 92, 114], note: '轻柔：轻弹即有充足力度，适合速弹、点弦或手劲偏小。' },
  { id: 'hard', label: 'Hard', y: [14, 36, 72], note: '硬朗：轻弹保持弱音，需重击才到满力度，强弱层次更大。' },
] as const;

/** Per-string advanced presets (strings 1..6 = high e' to low E) tuned for normalized 22 cm strings. */
export const ADVANCED_CURVE_PRESETS: readonly AdvancedCurvePreset[] = [
  {
    id: 'beginner', label: '新手', strings: [
      { x1: 3, y: [50, 88, 114], xmax: 130 }, { x1: 3, y: [50, 88, 114], xmax: 130 },
      { x1: 3, y: [49, 87, 113], xmax: 132 }, { x1: 3, y: [48, 86, 113], xmax: 134 },
      { x1: 4, y: [47, 85, 112], xmax: 136 }, { x1: 4, y: [46, 84, 111], xmax: 138 },
    ],
  },
  {
    id: 'fingerstyle', label: '真实指弹', strings: [
      { x1: 2, y: [42, 78, 107], xmax: 144 }, { x1: 2, y: [41, 77, 106], xmax: 146 },
      { x1: 2, y: [39, 74, 104], xmax: 148 }, { x1: 2, y: [37, 71, 102], xmax: 152 },
      { x1: 2, y: [35, 68, 100], xmax: 155 }, { x1: 2, y: [34, 66, 98], xmax: 158 },
    ],
  },
  {
    id: 'pick', label: '真实拨片', strings: [
      { x1: 2, y: [29, 63, 99], xmax: 156 }, { x1: 2, y: [28, 62, 98], xmax: 157 },
      { x1: 2, y: [27, 60, 97], xmax: 159 }, { x1: 2, y: [26, 59, 96], xmax: 161 },
      { x1: 2, y: [25, 57, 95], xmax: 163 }, { x1: 2, y: [24, 56, 94], xmax: 165 },
    ],
  },
];

export function matchAdvancedPreset(strings: readonly StringCurve[]): AdvancedCurvePreset | undefined {
  return ADVANCED_CURVE_PRESETS.find(p => p.strings.every((s, i) => {
    const c = strings[i];
    return !!c && c.x1 === s.x1 && c.xmax === s.xmax && c.y[0] === s.y[0] && c.y[1] === s.y[1] && c.y[2] === s.y[2];
  }));
}

export const defaultCurve = (): StringCurve => ({ x1: 0, y: [32, 64, 96], xmax: 127, custom: false });
export const defaultParams = (): Ag2Params => ({ midiDelay: 0, pluck: 50, noiseMask: false, strings: Array.from({ length: STRING_COUNT }, defaultCurve) });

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
  v[0] = p.midiDelay; v[1] = p.pluck; v[2] = p.noiseMask ? 1 : 0;
  p.strings.forEach((c, i) => { v.splice(CURVE_START + i * 6, 6, c.x1, c.y[0], c.y[1], c.y[2], c.xmax, c.custom ? 1 : 0); });
  if (p.reserved) v.splice(39, 11, ...p.reserved);
  return v;
}

export function buildPacket(p: Ag2Params): Uint8Array {
  if (p.strings.length !== STRING_COUNT || (p.reserved && p.reserved.length !== 11) || typeof p.noiseMask !== 'boolean') throw new Error('琴弦参数格式无效');
  if (!Number.isInteger(p.midiDelay) || p.midiDelay < 0 || p.midiDelay > 30 || !Number.isInteger(p.pluck) || p.pluck < 1 || p.pluck > 100) throw new Error('琴弦全局参数超出范围');
  const v = paramList(p);
  v.forEach((x, i) => { if (!Number.isInteger(x) || x < 0 || x > 0xffff) throw new Error(`参数 ${i + 1} 超出范围`); });
  p.strings.forEach((c, i) => {
    if (typeof c.custom !== 'boolean' || c.y.length !== 3) throw new Error('琴弦曲线格式无效');
    if (c.x1 > X1_MAX) throw new Error(`${i + 1} 弦起点超出 0~${X1_MAX}`);
    if (c.xmax < XMAX_MIN || c.xmax > XMAX_MAX) throw new Error(`${i + 1} 弦 Xmax 超出 ${XMAX_MIN}~${XMAX_MAX}`);
    if (c.y.some(y => y > 127)) throw new Error(`${i + 1} 弦曲线值超出 0~127`);
  });
  const out = new Uint8Array(130);
  out.set([0, 100]);
  v.forEach((x, i) => { out[2 + i * 2] = x & 0xff; out[3 + i * 2] = x >> 8; });
  return out;
}

export const RIGHT_HAND_GET: Command = { op: 0x0E, cmd: 0x1C, payload: Uint8Array.of(0), read: true, flags: 0x40 };
export const rightHandSet = (p: Ag2Params): Command => ({ op: 0x0E, cmd: 0x1B, flags: 0x40, payload: buildPacket(p) });
/** Require target + declared 100-byte data; a bare ACK or left-hand reply is not a curve. */
export function parseRightHand(data: ArrayLike<number>): Ag2Params | null {
  if (data.length < 102 || data[0] !== 0 || data[1] !== 100) return null;
  const v = Array.from({ length: PARAM_COUNT }, (_, i) => (data[2 + i * 2] ?? 0) + (data[3 + i * 2] ?? 0) * 256);
  if (v[2] !== 0 && v[2] !== 1) return null;
  const strings: StringCurve[] = [];
  for (let i = 0; i < STRING_COUNT; i++) {
    const b = CURVE_START + i * 6, mode = v[b + 5];
    if (mode !== 0 && mode !== 1) return null;
    strings.push({ x1: v[b] ?? 0, y: [v[b + 1] ?? 0, v[b + 2] ?? 0, v[b + 3] ?? 0], xmax: v[b + 4] ?? 0, custom: mode === 1 });
  }
  const p: Ag2Params = { midiDelay: v[0] ?? 0, pluck: v[1] === 0 ? 1 : v[1] ?? 1, noiseMask: v[2] === 1, strings, reserved: v.slice(39) };
  try { buildPacket(p); return p; } catch { return null; }
}
