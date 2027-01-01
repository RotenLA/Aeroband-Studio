import { ADVANCED_CURVE_PRESETS, CURVE_PRESETS, XMAX_MIN, XMAX_MAX, X1_MAX, type Ag2Params, type StringCurve } from './ag2Curve';

export function patchStrings(value: Ag2Params, selected: number | 'all', patch: Partial<StringCurve>): Ag2Params {
  return { ...value, strings: value.strings.map((c, i) => selected === 'all' || i === selected ? { ...c, ...patch } : c) };
}
/** Right-hand parameter 6 of each string is the curve mode: 0 = the three-step force setting (0xD8), 1 = the drawn curve. It follows the panel's mode, not the edit history. */
export function withCurveMode(value: Ag2Params, advanced: boolean): Ag2Params {
  return patchStrings(value, 'all', { custom: advanced });
}
export function applyCurvePreset(value: Ag2Params, selected: number | 'all', id: string): Ag2Params {
  const preset = CURVE_PRESETS.find(p => p.id === id);
  return preset ? patchStrings(value, selected, { y: [...preset.y], x1: 0, custom: true }) : value;
}
export function applyAdvancedCurvePreset(value: Ag2Params, id: string): Ag2Params {
  const preset = ADVANCED_CURVE_PRESETS.find(p => p.id === id);
  if (!preset) return value;
  return { ...value, strings: preset.strings.map(s => ({ x1: s.x1, y: [...s.y] as [number, number, number], xmax: s.xmax, custom: true })) };
}
export function dragCurvePoint(cur: StringCurve, point: number, x: number, y: number): Partial<StringCurve> {
  if (point === 4) return { xmax: Math.round(Math.max(XMAX_MIN, Math.min(XMAX_MAX, x))), custom: true };
  if (point === 0) return { x1: Math.round(Math.max(0, Math.min(X1_MAX, x * 127 / Math.max(cur.xmax, XMAX_MIN)))), custom: true };
  if (point < 1 || point > 3) return {};
  const ys: StringCurve['y'] = [...cur.y];
  ys[point - 1] = Math.round(Math.max(0, Math.min(127, y)));
  return { y: ys, custom: true };
}