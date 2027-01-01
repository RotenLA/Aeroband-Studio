import { useRef, useState, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import { Button } from '@/components/ui/button';
import { RotateCcw } from 'lucide-react';
import { cn } from '@/lib/utils';
import { ADVANCED_CURVE_PRESETS, CURVE_PRESETS, STRING_COUNT, XMAX_MIN, XMAX_MAX, curveXs, curveYs, defaultCurve, hermite, matchAdvancedPreset, type Ag2Params } from '@/lib/ag2Curve';
import { applyAdvancedCurvePreset, applyCurvePreset, dragCurvePoint, patchStrings, withCurveMode } from '@/lib/curveEditing';
import { Seg, Slider } from './Controls';
import { useLanguage } from '@/components/LanguageProvider';

const W = 360, H = 250, PL = 34, PR = 12, PT = 12, PB = 26;
const sx = (x: number) => PL + (x / XMAX_MAX) * (W - PL - PR);
const sy = (y: number) => H - PB - (y / 127) * (H - PT - PB);

type HardwareSettings = {sensitivity:number | null; onSensitivity:(v:number)=>void;};

export const SENSITIVITY_PRESET: readonly string[] = ['soft', 'line', 'hard'];
export function CurvePanel({ hardware, value, onChange, onCommit, onClose, style, closing, advanced, onAdvanced }: { hardware:HardwareSettings; advanced: boolean; onAdvanced: (v: boolean) => void; closing?: boolean; value: Ag2Params; onChange: (p: Ag2Params) => void; onCommit: (p: Ag2Params) => void; onClose: () => void; style: CSSProperties }) {
  const { t } = useLanguage();
  const [str, setStr] = useState<number>(0);
  const svg = useRef<SVGSVGElement>(null);
  const [dDelay, setDDelay] = useState<number | null>(null);
  const [dPluck, setDPluck] = useState<number | null>(null);
  const drag = useRef<number | null>(null);
  const latest = useRef(value);
  latest.current = value;
  const cur = value.strings[str] ?? defaultCurve();
  const update = (p: Ag2Params, send = true) => { const next = withCurveMode(p, advanced); latest.current = next; onChange(next); if (send) onCommit(next); };
  // The firmware only leaves one mode when told: switching sends the packet at once, and simple mode re-sends its force step.
  const switchMode = (next: boolean) => {
    if (next === advanced) return;
    onAdvanced(next);
    const packet = withCurveMode(latest.current, next); latest.current = packet; onChange(packet); onCommit(packet);
    if (!next && hardware.sensitivity !== null) hardware.onSensitivity(hardware.sensitivity);
  };
  const xs = curveXs(cur), ys = curveYs(cur);
  const pts = xs.map((x, i) => [x, ys[i] ?? 0] as [number, number]);
  const path = hermite(pts).map(([x, y], i) => `${i ? 'L' : 'M'}${sx(x).toFixed(1)} ${sy(Math.max(0, Math.min(127, y))).toFixed(1)}`).join(' ');
  const simplePreset = CURVE_PRESETS.find(p => p.y.every((y, i) => y === cur.y[i]) && cur.x1 === 0);
  const advPreset = matchAdvancedPreset(value.strings);
  // Simple mode IS the firmware string sensitivity (0xD8/0xD9): soft=轻 0, line=常规 1, hard=重 2.
  const simpleId = hardware.sensitivity === null ? undefined : SENSITIVITY_PRESET[hardware.sensitivity];
  const activeId = advanced ? advPreset?.id : simpleId ?? simplePreset?.id;
  const move = (e: React.PointerEvent) => {
    const i = drag.current, element = svg.current;
    if (i === null || !element) return;
    // Map through the SVG's own screen matrix so the point stays under the cursor at any zoom or letterbox.
    const m = element.getScreenCTM();
    if (!m) return;
    const pt = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse());
    const px = pt.x, py = pt.y;
    const x = (px - PL) / (W - PL - PR) * XMAX_MAX, y = (H - PB - py) / (H - PT - PB) * 127;
    const current = latest.current.strings[str] ?? defaultCurve();
    update(patchStrings(latest.current, str, dragCurvePoint(current, i, x, y)), false);
  };
  const release = () => { if (drag.current === null) return; drag.current = null; onCommit(latest.current); };

  return createPortal(<div className={cn('float-card hp-panel hp-dims hp-curve', advanced && 'advanced', closing && 'closing')} style={{ ...style, width: undefined }} role="dialog" aria-label="琴弦调整">
    <div className="float-card-head"><span>琴弦调整</span><Button variant="ghost" className="float-close" aria-label="关闭琴弦调整" onClick={onClose}>×</Button></div>
    <div className="curve-globals">
      <label className="hp-field"><span className="hp-label">MIDI 延时<b className="hp-value">{dDelay ?? value.midiDelay} ms</b></span><Slider label="MIDI 延时" onDraft={setDDelay} min={0} max={30} value={value.midiDelay} onCommit={v => update({ ...latest.current, midiDelay: v })} /></label>
      <label className="hp-field"><span className="hp-label">拍弦灵敏度<b className="hp-value">{dPluck ?? value.pluck}</b></span><Slider label="拍弦灵敏度" onDraft={setDPluck} min={1} max={100} value={value.pluck} onCommit={v => update({ ...latest.current, pluck: v })} /></label>
    </div>
    <div className="hp-row"><span className="hp-label">{t('拍弦杂音屏蔽')}</span><Seg label={t('拍弦杂音屏蔽')} items={[{v:0,t:t('关')},{v:1,t:t('开')}]} value={value.noiseMask ? 1 : 0} onChange={v => update({ ...latest.current, noiseMask: v === 1 })} /></div>
    <Seg label="曲线模式" items={[{ v: 0, t: '简易模式' }, { v: 1, t: '进阶模式' }]} value={advanced ? 1 : 0} onChange={v => switchMode(v === 1)} />
    {!advanced && <p className="hp-label">{t('简易曲线仅自由模式生效')}</p>}
    <div className={cn('curve-presets', !advanced && 'simple')}>{advanced ? <>
      {ADVANCED_CURVE_PRESETS.map(p => {
        const sample = { ...p.strings[2], custom: true }, sxs = curveXs(sample), sys = curveYs(sample);
        const icon = hermite(sxs.map((x, i) => [x, sys[i] ?? 0] as [number, number])).map(([x, y], i) => `${i ? 'L' : 'M'}${(x / XMAX_MAX * 36 + 2).toFixed(1)} ${(26 - Math.max(0, Math.min(127, y)) / 127 * 24).toFixed(1)}`).join(' ');
        return <Button variant="ghost" key={p.id} type="button" className={cn('curve-preset', activeId === p.id && 'on')} onClick={() => update(applyAdvancedCurvePreset(latest.current, p.id))}><svg viewBox="0 0 40 28" aria-hidden="true"><path d={icon} /></svg><span>{t(p.label)}</span></Button>;
      })}
      <Button variant="ghost" type="button" className="curve-preset curve-reset" onClick={() => update(patchStrings(latest.current, str, defaultCurve()))}><RotateCcw aria-hidden="true" /><span>{t('恢复默认')}</span></Button>
    </> : CURVE_PRESETS.map(p =>
      <Button variant="ghost" key={p.id} type="button" className={cn('curve-preset', activeId === p.id && 'on')} onClick={() => { const level = SENSITIVITY_PRESET.indexOf(p.id); update(applyCurvePreset(latest.current, 'all', p.id)); if (level >= 0) hardware.onSensitivity(level); }}>
        <svg viewBox="0 0 40 28" aria-hidden="true"><path d={hermite([[0, 0], [32, p.y[0]], [64, p.y[1]], [96, p.y[2]], [127, 127]]).map(([x, y], i) => `${i ? 'L' : 'M'}${(x / 127 * 36 + 2).toFixed(1)} ${(26 - y / 127 * 24).toFixed(1)}`).join(' ')} /></svg>
        <span>{p.label}</span></Button>)}</div>
    {advanced && <div className="curve-editor">
      <div className="curve-strings" role="radiogroup" aria-label="琴弦">{Array.from({ length: STRING_COUNT }, (_, i) => i).map(v =>
        <button key={v} type="button" role="radio" aria-checked={str === v} className={cn(str === v && 'on')} onClick={() => setStr(v)}>{v + 1}</button>)}</div>
      <svg ref={svg} className="curve-canvas" viewBox={`0 0 ${W} ${H}`} onPointerMove={move} onPointerUp={release} onPointerCancel={() => { drag.current = null; }}>
      {[0, 32, 64, 96, 127].map(y => <g key={y}><line className="cg" x1={PL} x2={W - PR} y1={sy(y)} y2={sy(y)} /><text className="ct" x={PL - 8} y={sy(y) + 3} textAnchor="end">{y}</text></g>)}
      {[0, 30, 60, 90, 120, 150, 180].map(x => <g key={x}><line className="cg" y1={PT} y2={H - PB} x1={sx(x)} x2={sx(x)} />{x > 0 && <text className="ct" x={sx(x)} y={H - PB + 16} textAnchor="middle">{x}</text>}</g>)}
      <line className="cx" x1={sx(cur.xmax)} x2={sx(cur.xmax)} y1={PT} y2={H - PB} />
      <path className="cl" d={path} />
      {pts.map(([x, y], i) => <circle key={i} role="slider" aria-label={i === 4 ? '传感器灵敏度' : `曲线点 ${i + 1}`} aria-valuemin={i === 4 ? XMAX_MIN : 0} aria-valuemax={i === 4 ? XMAX_MAX : 127} aria-valuenow={i === 4 ? cur.xmax : y} tabIndex={0} className={cn('cp', i === 4 && 'endpoint')} cx={sx(x)} cy={sy(y)} r={7}
        onKeyDown={e => { if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) return; e.preventDefault(); const step = e.key === 'ArrowLeft' || e.key === 'ArrowDown' ? -1 : 1; update(patchStrings(latest.current, str, dragCurvePoint(cur, i, x + step, y + step))); }}
        onPointerDown={e => { e.preventDefault(); e.currentTarget.setPointerCapture(e.pointerId); drag.current = i; }} />)}
    </svg></div>}
  </div>, document.body);
}
