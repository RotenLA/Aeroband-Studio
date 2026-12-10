import { useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { CURVE_PRESETS, STRING_COUNT, X1_MAX, XMAX_MIN, XMAX_MAX, curveXs, curveYs, defaultParams, hermite, type Ag2Params, type StringCurve } from '@/lib/ag2Curve';
import { Seg, Slider, Toggle } from './GuitarHome';

// Plot area inside the SVG: x 0..180 (hit strength), y 0..127 (velocity).
const W = 720, H = 330, PL = 44, PR = 16, PT = 14, PB = 30;
const sx = (x: number) => PL + (x / XMAX_MAX) * (W - PL - PR);
const sy = (y: number) => H - PB - (y / 127) * (H - PT - PB);

const presetOf = (c: StringCurve) => c.custom ? CURVE_PRESETS.find(p => p.y.every((y, i) => y === c.y[i])) : undefined;

export function CurvePanel({ value, onChange, connected, onWrite, onClose }: { value: Ag2Params; onChange: (p: Ag2Params) => void; connected: boolean; onWrite: () => void; onClose: () => void }) {
  const [str, setStr] = useState(0);
  const [link, setLink] = useState(false);
  const svg = useRef<SVGSVGElement>(null);
  const drag = useRef<number | null>(null);
  const cur = value.strings[str] ?? value.strings[0]!;
  const patch = (p: Partial<StringCurve>) => onChange({ ...value, strings: value.strings.map((c, i) => (link || i === str) ? { ...c, ...p } : c) });
  const xs = curveXs(cur), ys = curveYs(cur);
  const pts = xs.map((x, i) => [x, ys[i] ?? 0] as [number, number]);
  const path = hermite(pts).map(([x, y], i) => `${i ? 'L' : 'M'}${sx(x).toFixed(1)} ${sy(Math.max(0, Math.min(127, y))).toFixed(1)}`).join(' ');
  const preset = presetOf(cur);

  const toData = (e: React.PointerEvent) => {
    const r = svg.current!.getBoundingClientRect();
    const px = (e.clientX - r.left) / r.width * W, py = (e.clientY - r.top) / r.height * H;
    return { x: (px - PL) / (W - PL - PR) * XMAX_MAX, y: (H - PB - py) / (H - PT - PB) * 127 };
  };
  const move = (e: React.PointerEvent) => {
    const i = drag.current; if (i === null) return;
    const d = toData(e);
    if (i === 0) patch({ x1: Math.round(Math.max(0, Math.min(X1_MAX, d.x * 127 / Math.max(cur.xmax, XMAX_MIN)))), custom: true });
    else { const y = [...cur.y] as StringCurve['y']; y[i - 1] = Math.round(Math.max(0, Math.min(127, d.y))); patch({ y, custom: true }); }
  };

  return <div className="float-card hp-panel hp-curve" role="dialog" aria-label="琴弦调整">
    <div className="float-card-head"><span>琴弦调整</span><button className="float-close" aria-label="关闭琴弦调整" onClick={onClose}>×</button></div>
    <div className="curve-globals">
      <label className="hp-field"><span className="hp-label">MIDI 延时<b className="hp-value">{value.midiDelay} ms</b></span><Slider label="MIDI 延时" min={0} max={30} value={value.midiDelay} onCommit={v => onChange({ ...value, midiDelay: v })} /></label>
      <label className="hp-field"><span className="hp-label">拍弦灵敏度<b className="hp-value">{value.pluck}</b></span><Slider label="拍弦灵敏度" min={0} max={100} value={value.pluck} onCommit={v => onChange({ ...value, pluck: v })} /></label>
      <div className="hp-row"><span className="hp-label">拍弦杂音屏蔽</span><Toggle label="拍弦杂音屏蔽" on={value.noiseMask} onChange={v => onChange({ ...value, noiseMask: v })} /></div>
    </div>
    <div className="curve-bar">
      <div className="hp-seg" role="tablist" aria-label="琴弦">{Array.from({ length: STRING_COUNT }, (_, i) =>
        <button key={i} type="button" role="tab" aria-selected={i === str} className={cn(i === str && !link && 'on', link && 'on')} onClick={() => { setStr(i); setLink(false); }}>{i + 1} 弦</button>)}</div>
      <div className="hp-row"><span className="hp-label">六弦联动</span><Toggle label="六弦联动" on={link} onChange={setLink} /></div>
      <Seg label="曲线模式" items={[{ v: 0, t: '三挡力度' }, { v: 1, t: '自定义' }]} value={cur.custom ? 1 : 0} onChange={v => patch({ custom: v === 1 })} />
    </div>
    <div className="curve-presets">{CURVE_PRESETS.map(p =>
      <button key={p.id} type="button" className={cn('curve-preset', preset?.id === p.id && 'on')} onClick={() => patch({ y: [...p.y] as StringCurve['y'], x1: 0, custom: true })}>
        <svg viewBox="0 0 40 28" aria-hidden="true"><path d={hermite([[0, 0], [32, p.y[0]], [64, p.y[1]], [96, p.y[2]], [127, 127]]).map(([x, y], i) => `${i ? 'L' : 'M'}${(x / 127 * 36 + 2).toFixed(1)} ${(26 - y / 127 * 24).toFixed(1)}`).join(' ')} /></svg>
        <span>{p.label}</span></button>)}</div>
    <svg ref={svg} className={cn('curve-canvas', !cur.custom && 'muted')} viewBox={`0 0 ${W} ${H}`} onPointerMove={move} onPointerUp={() => { drag.current = null; }} onPointerLeave={() => { drag.current = null; }}>
      {[0, 32, 64, 96, 127].map(y => <g key={y}><line className="cg" x1={PL} x2={W - PR} y1={sy(y)} y2={sy(y)} /><text className="ct" x={PL - 8} y={sy(y) + 3} textAnchor="end">{y}</text></g>)}
      {[0, 30, 60, 90, 120, 150, 180].map(x => <g key={x}><line className="cg" y1={PT} y2={H - PB} x1={sx(x)} x2={sx(x)} />{x > 0 && <text className="ct" x={sx(x)} y={H - PB + 16} textAnchor="middle">{x}</text>}</g>)}
      <line className="cx" x1={sx(cur.xmax)} x2={sx(cur.xmax)} y1={PT} y2={H - PB} />
      <path className="cl" d={path} />
      {pts.map(([x, y], i) => {
        const fixed = i === 4;
        return <circle key={i} className={cn('cp', fixed && 'fixed')} cx={sx(x)} cy={sy(y)} r={fixed ? 5 : 7}
          onPointerDown={e => { if (fixed || !cur.custom) return; (e.target as Element).setPointerCapture(e.pointerId); drag.current = i; }} />;
      })}
    </svg>
    <div className="curve-foot">
      <label className="hp-field curve-xmax"><span className="hp-label">满力度点 Xmax<b className="hp-value">{cur.xmax}</b></span><Slider label="满力度点 Xmax" min={XMAX_MIN} max={XMAX_MAX} value={cur.xmax} onCommit={v => patch({ xmax: v })} /></label>
      <div className="curve-values">{[['X1', cur.x1], ['Y2', cur.y[0]], ['Y3', cur.y[1]], ['Y4', cur.y[2]], ['Xmax', cur.xmax]].map(([k, v]) => <span key={k}><small>{k}</small><b>{v}</b></span>)}</div>
      <div className="curve-actions"><Button size="sm" variant="outline" onClick={() => onChange(defaultParams())}>恢复默认</Button><Button size="sm" disabled={!connected} title={connected ? '写入琴体' : '请先连接'} onClick={onWrite}>写入琴体</Button></div>
    </div>
    <p className="curve-note">{!cur.custom ? '三挡力度：琴体按内置三挡力度工作，曲线仅供参考。' : preset ? preset.note : '自定义：拖动控制点调整，末点固定在 (Xmax, 127)。'}</p>
  </div>;
}
