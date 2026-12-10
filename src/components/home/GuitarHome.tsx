import { useRef, useState, type ReactNode } from 'react';
import { Lock } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { Command } from '@/lib/protocol/xmos';
import {
  TAP_MODES, PLATE_SOUNDS, TAP_TRIGGERS, tapZoneMode, tapZoneSound, tapVelocityMax, tapRefresh,
  tapMidiEnable, tapMidiTrigger, tapMidiNote, midiOutputChannel, midiLocalControl, mpeMode, pitchBendRange, vibCc,
} from '@/lib/protocol/guitarControls';
import { CurvePanel } from './CurvePanel';
import { defaultParams, type Ag2Params } from '@/lib/ag2Curve';

type PanelId = 'tap0' | 'tap1' | 'tap2' | 'strings' | 'neck' | 'midi' | null;
type Zone = { mode: number; sound: number; midiOn: boolean; trigger: number; note: number };
export type ChainChip = { name: string; on: boolean };

interface Props {
  connected: boolean;
  onSend: (commands: Command[]) => void;
  onWriteCurve: (p: Ag2Params) => void;
  chain: ChainChip[];
  onOpenEffects: () => void;
}

const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const noteName = (n: number) => `${NOTE_NAMES[n % 12]}${Math.floor(n / 12) - 1}`;
// Tap zone centres in the guitar drawing (viewBox 1200 × 460), shared by the art and the hotspots.
const ZONES = [{ x: 168, y: 142 }, { x: 168, y: 318 }, { x: 292, y: 230 }];
const pct = (x: number, y: number) => ({ left: `${(x / 1200) * 100}%`, top: `${(y / 460) * 100}%` });

function Field({ label, value, children }: { label: string; value?: ReactNode; children: ReactNode }) {
  return <label className="hp-field"><span className="hp-label">{label}{value !== undefined && <b className="hp-value">{value}</b>}</span>{children}</label>;
}
export function Seg<T extends string | number>({ items, value, onChange, label }: { items: readonly { v: T; t: string }[]; value: T; onChange: (v: T) => void; label: string }) {
  return <div className="hp-seg" role="radiogroup" aria-label={label}>{items.map(i =>
    <button key={String(i.v)} type="button" role="radio" aria-checked={i.v === value} className={cn(i.v === value && 'on')} onClick={() => onChange(i.v)}>{i.t}</button>)}</div>;
}
export function Toggle({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label: string }) {
  return <button type="button" role="switch" aria-checked={on} aria-label={label} className={cn('hp-toggle', on && 'on')} onClick={() => onChange(!on)}><i /></button>;
}
/** Range that shows the value while dragging and sends once on release. */
export function Slider({ min, max, value, onCommit, label }: { min: number; max: number; value: number; onCommit: (v: number) => void; label: string }) {
  const [v, setV] = useState<number | null>(null);
  const shown = v ?? value;
  const commit = () => { if (v !== null) { onCommit(v); setV(null); } };
  return <input className="hp-range" type="range" aria-label={label} min={min} max={max} value={shown}
    style={{ ['--fill' as string]: `${((shown - min) / (max - min)) * 100}%` }}
    onChange={e => setV(+e.target.value)} onPointerUp={commit} onKeyUp={commit} onBlur={commit} />;
}

function Panel({ title, sub, onClose, className, style, children }: { title: string; sub?: string; onClose: () => void; className?: string; style?: React.CSSProperties; children: ReactNode }) {
  return <div className={cn('float-card hp-panel', className)} style={style} role="dialog" aria-label={title}>
    <div className="float-card-head"><span>{title}{sub && <small> {sub}</small>}</span><button className="float-close" aria-label={`关闭${title}`} onClick={onClose}>×</button></div>
    {children}
  </div>;
}

function GuitarArt() {
  const frets = Array.from({ length: 22 }, (_, i) => 600 + 545 * (1 - Math.pow(2, -(i + 1) / 12)) / (1 - Math.pow(2, -22 / 12)));
  const strings = Array.from({ length: 6 }, (_, i) => 192 + i * 15.2);
  const wave = (y: number, i: number) => {
    let d = `M 352 ${y}`;
    for (let x = 352; x <= 1150; x += 8) d += ` L ${x} ${(y + Math.sin((x + i * 40) / 34) * (x < 600 ? 2.4 : 1.2)).toFixed(2)}`;
    return d;
  };
  const fret12 = frets[11] ?? 0, fret11 = frets[10] ?? 0, mid12 = (fret11 + fret12) / 2;
  return <svg className="guitar-art" viewBox="0 0 1200 460" aria-hidden="true">
    <g className="ga-line">
      <path d="M120 58 C 60 58 40 120 40 230 C 40 340 60 402 120 402 L 470 402 C 540 402 560 360 600 300 L 600 160 C 560 100 540 58 470 58 Z" />
      <path className="ga-faint" d="M132 74 C 80 74 58 128 58 230 C 58 332 80 386 132 386 L 462 386 C 524 386 544 350 584 292 L 584 168 C 544 110 524 74 462 74 Z" />
      {ZONES.map((z, i) => <g key={i}><circle cx={z.x} cy={z.y} r={50} /><circle className="ga-faint" cx={z.x} cy={z.y} r={40} /></g>)}
      <rect x={396} y={112} width={58} height={236} rx={8} />
      <rect className="ga-faint" x={406} y={124} width={38} height={212} rx={5} />
      <rect x={360} y={180} width={22} height={100} rx={4} />
      <path d="M600 178 L 1160 186 L 1160 274 L 600 282" />
      {frets.map((x, i) => <line key={i} className="ga-faint" x1={x} y1={179 + (x - 600) / 70} x2={x} y2={281 - (x - 600) / 70} />)}
      <rect x={1160} y={180} width={18} height={100} rx={4} />
      <rect className="ga-faint" x={330} y={406} width={240} height={10} rx={5} />
    </g>
    <g className="ga-strings">{strings.map((y, i) => <path key={i} d={wave(y, i)} style={{ strokeWidth: 0.9 + i * 0.18 }} />)}</g>
    <circle className="ga-dot" cx={mid12} cy={strings[0]! + 7.6} r={4} />
    <circle className="ga-dot" cx={mid12} cy={strings[4]! + 7.6} r={4} />
  </svg>;
}

export function GuitarHome({ connected, onSend, onWriteCurve, chain, onOpenEffects }: Props) {
  const [open, setOpen] = useState<PanelId>(null);
  const [zones, setZones] = useState<Zone[]>(() => ZONES.map(() => ({ mode: 1, sound: 2, midiOn: true, trigger: 0, note: 36 })));
  const [velMax, setVelMax] = useState(127);
  const [tapTab, setTapTab] = useState<'ag' | 'midi'>('ag');
  const [midi, setMidi] = useState({ mpe: false, channel: 0, local: true, bend: 12 as 12 | 24, cc: 74 });
  const [curve, setCurve] = useState<Ag2Params>(defaultParams);
  const wrap = useRef<HTMLDivElement>(null);
  const toggle = (p: PanelId) => setOpen(o => o === p ? null : p);
  const zoneIdx = open?.startsWith('tap') ? Number(open.slice(3)) : -1;
  const zone = zones[zoneIdx];
  const setZone = (patch: Partial<Zone>, cmds: Command[]) => {
    setZones(zs => zs.map((z, i) => i === zoneIdx ? { ...z, ...patch } : z)); onSend(cmds);
  };

  return <div className="home-stage" onClick={e => { if (e.target === e.currentTarget) setOpen(null); }}>
    <div className="guitar-wrap" ref={wrap}>
      <GuitarArt />
      {ZONES.map((z, i) => <button key={i} type="button" className={cn('hp-hot hp-zone', open === `tap${i}` && 'on')} style={pct(z.x, z.y)} aria-label={`敲击区 ${i + 1}`} onClick={() => toggle(`tap${i}` as PanelId)}><span>{i + 1}</span></button>)}
      <button type="button" className={cn('hp-hot hp-tag', open === 'strings' && 'on')} style={pct(500, 108)} onClick={() => toggle('strings')}>琴弦力度</button>
      <button type="button" className={cn('hp-hot hp-tag', open === 'neck' && 'on')} style={pct(880, 150)} onClick={() => toggle('neck')}>指板调整</button>
      <button type="button" className={cn('hp-hot hp-tag', open === 'midi' && 'on')} style={pct(168, 440)} onClick={() => toggle('midi')}>MIDI 模式</button>

      {zone && <Panel title={`敲击区 ${zoneIdx + 1}`} className="hp-tap" style={pct(620, ZONES[zoneIdx]!.y)} onClose={() => setOpen(null)}>
        <Seg label="输出" items={[{ v: 'ag', t: 'to AG' }, { v: 'midi', t: 'to MIDI' }] as const} value={tapTab} onChange={setTapTab} />
        {tapTab === 'ag' ? <>
          <Field label="分区模式"><select className="hp-select" value={zone.mode} onChange={e => setZone({ mode: +e.target.value }, [tapZoneMode(zoneIdx, +e.target.value), tapRefresh])}>{TAP_MODES.map((m, i) => <option key={m} value={i}>{m}</option>)}</select></Field>
          <Field label="音效"><select className="hp-select" value={zone.sound} onChange={e => setZone({ sound: +e.target.value }, [tapZoneSound(zoneIdx, +e.target.value), tapRefresh])}>{PLATE_SOUNDS.map((m, i) => <option key={m} value={i}>{m}</option>)}</select></Field>
          <Field label="力度上限（三区共用）" value={velMax}><Slider label="力度上限" min={0} max={127} value={velMax} onCommit={v => { setVelMax(v); onSend([tapVelocityMax(v), tapRefresh]); }} /></Field>
        </> : <>
          <div className="hp-row"><span className="hp-label">MIDI Out</span><Toggle label="MIDI Out" on={zone.midiOn} onChange={v => setZone({ midiOn: v }, [tapMidiEnable(zoneIdx, v)])} /></div>
          <Field label="触发方式"><Seg label="触发方式" items={TAP_TRIGGERS.map((t, i) => ({ v: i, t }))} value={zone.trigger} onChange={v => setZone({ trigger: v }, [tapMidiTrigger(zoneIdx, v)])} /></Field>
          <Field label="音符" value={`${zone.note} · ${noteName(zone.note)}`}><Slider label="音符" min={0} max={127} value={zone.note} onCommit={v => setZone({ note: v }, [tapMidiNote(zoneIdx, v)])} /></Field>
        </>}
      </Panel>}

      {open === 'midi' && <Panel title="MIDI 模式" className="hp-midi" style={pct(250, 250)} onClose={() => setOpen(null)}>
        <Seg label="MIDI 模式" items={[{ v: 0, t: 'Normal' }, { v: 1, t: 'MPE' }]} value={midi.mpe ? 1 : 0} onChange={v => { setMidi(m => ({ ...m, mpe: v === 1 })); onSend([mpeMode(v === 1)]); }} />
        {!midi.mpe ? <>
          <Field label="输出通道"><select className="hp-select" value={midi.channel} onChange={e => { const ch = +e.target.value; setMidi(m => ({ ...m, channel: ch })); onSend([midiOutputChannel(ch)]); }}>
            <option value={0}>分弦（每弦一通道）</option>{Array.from({ length: 16 }, (_, i) => <option key={i} value={i + 1}>通道 {i + 1}</option>)}</select></Field>
          <div className="hp-row"><span className="hp-label">本地控制</span><Toggle label="本地控制" on={midi.local} onChange={v => { setMidi(m => ({ ...m, local: v })); onSend([midiLocalControl(v)]); }} /></div>
        </> : <>
          <Field label="弯音范围"><Seg label="弯音范围" items={[{ v: 12, t: '±12 半音' }, { v: 24, t: '±24 半音' }] as const} value={midi.bend} onChange={v => { setMidi(m => ({ ...m, bend: v })); onSend([pitchBendRange(v)]); }} /></Field>
          <Field label="推揉控制器 Vib CC" value={midi.cc}><Slider label="Vib CC" min={0} max={127} value={midi.cc} onCommit={v => { setMidi(m => ({ ...m, cc: v })); onSend([vibCc(v)]); }} /></Field>
        </>}
      </Panel>}

      {open === 'neck' && <Panel title="指板调整" className="hp-neck" style={pct(700, 300)} onClose={() => setOpen(null)}>
        <div className="hp-locked"><Lock size={16} /><span>该功能暂未开放</span></div>
      </Panel>}

      {open === 'strings' && <CurvePanel value={curve} onChange={setCurve} connected={connected} onWrite={() => onWriteCurve(curve)} onClose={() => setOpen(null)} />}
    </div>

    <button type="button" className="fx-preview" onClick={onOpenEffects} aria-label="打开效果器">
      <span className="fx-preview-head"><span>效果器</span><small>点击展开 · 自动切手动挡</small></span>
      <span className="fx-preview-chain">{chain.map((c, i) => <span key={i} className={cn('fx-chip', !c.name && 'empty', c.name && !c.on && 'off')}>{c.name || '空'}</span>)}</span>
    </button>
  </div>;
}
