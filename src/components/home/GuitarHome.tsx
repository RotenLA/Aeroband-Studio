import { useState, type ReactNode } from 'react';
import guitarLine from '@/assets/home/guitar-line.webp';
import { ScaledDevice } from '@/components/hardware/DeviceFace';
import type { EffectPage } from '@/config/effects';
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
export type ChainChip = { label: string; name: string; on: boolean; page?: EffectPage; values: number[] };

interface Props {
  connected: boolean;
  onSend: (commands: Command[]) => void;
  onWriteCurve: (p: Ag2Params) => void;
  chain: ChainChip[];
  onOpenEffects: () => void;
}

const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const noteName = (n: number) => `${NOTE_NAMES[n % 12]}${Math.floor(n / 12) - 1}`;
// Layout frame copied from the approved render (08-home-overview): 1536 × 840 px, origin at render (128, 130).
// The line art is the approved clean drawing (07), so every overlay keeps its place at any window size.
const FW = 1536, FH = 840;
const fx = (x: number) => `${((x - 128) / FW) * 100}%`;
const fy = (y: number) => `${((y - 130) / FH) * 100}%`;
// Physical rings left → right carry labels 3, 2, 1 (zone index 2, 1, 0).
const RINGS = [{ zone: 2, x: 459 }, { zone: 1, x: 569 }, { zone: 0, x: 680 }];
const RING_Y = 425, RING_R = 43;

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

export function GuitarHome({ connected, onSend, onWriteCurve, chain, onOpenEffects }: Props) {
  const [open, setOpen] = useState<PanelId>(null);
  const [zones, setZones] = useState<Zone[]>(() => [0, 1, 2].map(() => ({ mode: 1, sound: 2, midiOn: true, trigger: 0, note: 36 })));
  const [velMax, setVelMax] = useState(127);
  const [tapTab, setTapTab] = useState<'ag' | 'midi'>('ag');
  const [midi, setMidi] = useState({ mpe: false, channel: 0, local: true, bend: 12 as 12 | 24, cc: 74 });
  const [curve, setCurve] = useState<Ag2Params>(defaultParams);
  const [pick, setPick] = useState<number | null>(null);
  const openTap = (zone: number, tab: 'ag' | 'midi') => {
    const id = `tap${zone}` as PanelId;
    setOpen(o => (o === id && tapTab === tab ? null : id)); setTapTab(tab);
  };
  const toggle = (p: PanelId) => setOpen(o => o === p ? null : p);
  const zoneIdx = open?.startsWith('tap') ? Number(open.slice(3)) : -1;
  const zone = zones[zoneIdx];
  const setZone = (patch: Partial<Zone>, cmds: Command[]) => {
    setZones(zs => zs.map((z, i) => i === zoneIdx ? { ...z, ...patch } : z)); onSend(cmds);
  };
  const agText = (z: Zone) => z.mode === 1 ? PLATE_SOUNDS[z.sound] ?? '' : TAP_MODES[z.mode] ?? '';
  const shown = pick ?? Math.max(0, chain.findIndex(c => c.page));
  const shownChip = chain[shown];

  return <div className="home-stage" onClick={e => { if (e.target === e.currentTarget) setOpen(null); }}>
    <div className="guitar-wrap">
      <img className="guitar-line" src={guitarLine} alt="" draggable={false} decoding="sync" fetchPriority="high" style={{ top: fy(268), height: `${(548 / FH) * 100}%` }} />

      <span className="hp-rowlabel" style={{ left: fx(398), top: fy(190) }}>to AG</span>
      <span className="hp-rowlabel" style={{ left: fx(398), top: fy(245) }}>to MIDI</span>
      {RINGS.map(({ zone: zi, x }) => {
        const z = zones[zi]!;
        return <div key={zi} className="hp-col">
          <span className="hp-colnum" style={{ left: fx(x), top: fy(150) }}>{zi + 1}</span>
          <button type="button" className={cn('hp-btn hp-cell', open === `tap${zi}` && tapTab === 'ag' && 'on')} style={{ left: fx(x), top: fy(190) }} aria-label={`敲击区 ${zi + 1} to AG`} onClick={() => openTap(zi, 'ag')}>{agText(z)}</button>
          <button type="button" className={cn('hp-btn hp-cell', open === `tap${zi}` && tapTab === 'midi' && 'on', !z.midiOn && 'dim')} style={{ left: fx(x), top: fy(245) }} aria-label={`敲击区 ${zi + 1} to MIDI`} onClick={() => openTap(zi, 'midi')}>{z.midiOn ? `Note ${z.note}` : 'OFF'}</button>
          <i className="hp-lead" style={{ left: fx(x), top: fy(266), height: `${((RING_Y - RING_R - 4 - 266) / FH) * 100}%` }} />
          <button type="button" className={cn('hp-ring', open === `tap${zi}` && 'on')} style={{ left: fx(x), top: fy(RING_Y), width: `${((RING_R * 2) / FW) * 100}%` }} aria-label={`敲击区 ${zi + 1}`} onClick={() => openTap(zi, 'ag')} />
        </div>;
      })}

      <button type="button" className={cn('hp-btn hp-tag', open === 'midi' && 'on')} style={{ left: fx(258), top: fy(551) }} onClick={() => toggle('midi')}>MIDI 模式</button>
      <button type="button" className={cn('hp-btn hp-tag', open === 'strings' && 'on')} style={{ left: fx(572), top: fy(629) }} onClick={() => toggle('strings')}>琴弦调整</button>
      <button type="button" className={cn('hp-btn hp-tag', open === 'neck' && 'on')} style={{ left: fx(1178), top: fy(464) }} onClick={() => toggle('neck')}>指板调整</button>

      {zone && <Panel title={`敲击区 ${zoneIdx + 1} · ${tapTab === 'ag' ? 'to AG' : 'to MIDI'}`} className="hp-tap" style={{ left: fx(764), top: fy(150) }} onClose={() => setOpen(null)}>
        {tapTab === 'ag' ? <>
          <Field label="模式"><select className="hp-select" value={zone.mode} onChange={e => setZone({ mode: +e.target.value }, [tapZoneMode(zoneIdx, +e.target.value), tapRefresh])}>{TAP_MODES.map((m, i) => <option key={m} value={i}>{m}</option>)}</select></Field>
          <Field label="音效"><select className="hp-select" value={zone.sound} disabled={zone.mode !== 1} onChange={e => setZone({ sound: +e.target.value }, [tapZoneSound(zoneIdx, +e.target.value), tapRefresh])}>{PLATE_SOUNDS.map((m, i) => <option key={m} value={i}>{m}</option>)}</select></Field>
          <Field label="力度上限（三区共用）" value={velMax}><Slider label="力度上限" min={0} max={127} value={velMax} onCommit={v => { setVelMax(v); onSend([tapVelocityMax(v), tapRefresh]); }} /></Field>
        </> : <>
          <div className="hp-row"><span className="hp-label">MIDI 输出</span><Toggle label="MIDI 输出" on={zone.midiOn} onChange={v => setZone({ midiOn: v }, [tapMidiEnable(zoneIdx, v)])} /></div>
          <Field label="触发方式"><Seg label="触发方式" items={TAP_TRIGGERS.map((t, i) => ({ v: i, t }))} value={zone.trigger} onChange={v => setZone({ trigger: v }, [tapMidiTrigger(zoneIdx, v)])} /></Field>
          <Field label="音符" value={`${zone.note} · ${noteName(zone.note)}`}><Slider label="音符" min={0} max={127} value={zone.note} onCommit={v => setZone({ note: v }, [tapMidiNote(zoneIdx, v)])} /></Field>
        </>}
      </Panel>}

      {open === 'midi' && <Panel title="MIDI 设置" className="hp-midi" style={{ left: fx(189), top: fy(590) }} onClose={() => setOpen(null)}>
        <Seg label="MIDI 模式" items={[{ v: 0, t: 'Normal' }, { v: 1, t: 'MPE' }]} value={midi.mpe ? 1 : 0} onChange={v => { setMidi(m => ({ ...m, mpe: v === 1 })); onSend([mpeMode(v === 1)]); }} />
        {!midi.mpe ? <>
          <Field label="输出通道"><select className="hp-select" value={midi.channel} onChange={e => { const ch = +e.target.value; setMidi(m => ({ ...m, channel: ch })); onSend([midiOutputChannel(ch)]); }}>
            <option value={0}>分弦多通道</option>{Array.from({ length: 16 }, (_, i) => <option key={i} value={i + 1}>通道 {i + 1}</option>)}</select></Field>
          <div className="hp-row"><span className="hp-label">本地控制</span><Toggle label="本地控制" on={midi.local} onChange={v => { setMidi(m => ({ ...m, local: v })); onSend([midiLocalControl(v)]); }} /></div>
        </> : <>
          <Field label="弯音范围"><Seg label="弯音范围" items={[{ v: 12, t: '±12 半音' }, { v: 24, t: '±24 半音' }] as const} value={midi.bend} onChange={v => { setMidi(m => ({ ...m, bend: v })); onSend([pitchBendRange(v)]); }} /></Field>
          <Field label="推揉控制器 Vib CC" value={midi.cc}><Slider label="Vib CC" min={0} max={127} value={midi.cc} onCommit={v => { setMidi(m => ({ ...m, cc: v })); onSend([vibCc(v)]); }} /></Field>
        </>}
      </Panel>}

      {open === 'neck' && <Panel title="指板调整" className="hp-neck" style={{ left: fx(1104), top: fy(500) }} onClose={() => setOpen(null)}>
        <div className="hp-locked"><Lock size={16} /><span>该功能暂未开放</span></div>
      </Panel>}

      <div className="fx-preview" style={{ left: fx(1053), top: fy(679), width: `${(513 / FW) * 100}%`, height: `${(288 / FH) * 100}%` }}>
        <div className="fx-preview-head"><span>效果器</span><button type="button" className="fx-open" onClick={onOpenEffects}>↗ 展开</button></div>
        <div className="fx-preview-chain">{chain.map((c, i) => <button type="button" key={i} className={cn('fx-chip', !c.page && 'empty', i === shown && c.page && 'on')} title={c.name || '空槽位'} onClick={() => setPick(i)}>{c.label}</button>)}</div>
        <button type="button" className="fx-preview-device" onClick={onOpenEffects} aria-label="展开效果器">
          {shownChip?.page ? <ScaledDevice key={shownChip.page.id} page={shownChip.page} values={shownChip.values} enabled={shownChip.on} box="fit" /> : <span className="fx-empty">空槽位</span>}
        </button>
        <div className="fx-preview-chain fx-states">{chain.map((c, i) => <span key={i} className={cn(!c.on && 'off')}>{c.page ? (c.on ? 'ON' : 'BYPASS') : '—'}</span>)}</div>
      </div>
    </div>
    {/* Outside the scaled frame: the frame's size containment would otherwise trap this centred fixed card. */}
      {open === 'strings' && <CurvePanel value={curve} onChange={setCurve} connected={connected} onWrite={() => onWriteCurve(curve)} onClose={() => setOpen(null)} />}
  </div>;
}
