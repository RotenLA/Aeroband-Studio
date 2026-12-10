import { useEffect, useState, type ReactNode, type CSSProperties, type MouseEvent } from 'react';
import { createPortal } from 'react-dom';
import { Button } from '@/components/ui/button';
import { Seg, Slider, Toggle } from './Controls';
import guitarLine from '@/assets/home/guitar-line.webp';
import { ScaledDevice } from '@/components/hardware/DeviceFace';
import type { EffectPage } from '@/config/effects';
import { Lock, SlidersHorizontal, Guitar, Maximize2 } from 'lucide-react';
import { MidiDin } from './icons';
import { cn } from '@/lib/utils';
import type { Command } from '@/lib/protocol/xmos';
import {
  TAP_MODES, TAP_MODE_ORDER, PLATE_SOUNDS, TAP_TRIGGERS, CLOCK_MODES, midiClockMode, tapZoneMode, tapZoneSound, tapVelocityMax, tapRefresh,
  tapMidiEnable, tapMidiTrigger, tapMidiNote, midiOutputChannel, midiLocalControl, mpeMode, pitchBendRange,
} from '@/lib/protocol/guitarControls';
import { CurvePanel } from './CurvePanel';
import { defaultParams, type Ag2Params } from '@/lib/ag2Curve';
import type { GuitarSettings } from '@/lib/protocol/guitarSettings';

type PanelId = 'tap0' | 'tap1' | 'tap2' | 'strings' | 'neck' | 'midi' | null;
type Zone = { mode: number; sound: number; midiOn: boolean; trigger: number; note: number };
export type ChainChip = { label: string; name: string; on: boolean; page?: EffectPage; values: number[] };

interface Props {
  connected: boolean;
  settings: GuitarSettings | null;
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
function Panel({ title, sub, onClose, className, style, children }: { title: string; sub?: string; onClose: () => void; className?: string; style?: React.CSSProperties; children: ReactNode }) {
  return createPortal(<div className={cn('float-card hp-panel', className)} style={style} role="dialog" aria-label={title}>
    <div className="float-card-head"><span>{title}{sub && <small> {sub}</small>}</span><Button variant="ghost" className="float-close" aria-label={`关闭${title}`} onClick={onClose}>×</Button></div>
    {children}
  </div>, document.body);
}

export function GuitarHome({ settings, onSend, onWriteCurve, chain, onOpenEffects }: Props) {
  const [open, setOpen] = useState<PanelId>(null);
  const [zones, setZones] = useState<Zone[]>(() => [0, 1, 2].map(() => ({ mode: 1, sound: 2, midiOn: true, trigger: 0, note: 36 })));
  const [velMax, setVelMax] = useState(127);
  const [tapTab, setTapTab] = useState<'ag' | 'midi'>('ag');
  const [midi, setMidi] = useState({ mpe: false, channel: 0, local: true, bend: 12 as 12 | 24, clock: 1, clockOn: false });
  const [curve, setCurve] = useState<Ag2Params>(defaultParams);
  const [anchor, setAnchor] = useState<CSSProperties>({});
  useEffect(() => {
    if (!settings) return;
    setZones(current => current.map((zone, index) => ({ ...zone, ...settings.zones[index] })));
    setMidi(current => ({ ...current, ...settings.midi }));
    if (settings.velMax !== undefined) setVelMax(settings.velMax);
  }, [settings]);
  const place = (e: MouseEvent<HTMLElement>, width: number, height: number) => {
    const r = e.currentTarget.getBoundingClientRect();
    const w = Math.min(width, window.innerWidth - 24);
    const h = Math.min(height, window.innerHeight - 92);
    setAnchor({ left: Math.max(12, Math.min(r.left, window.innerWidth - w - 12)), top: r.bottom + h + 20 <= window.innerHeight ? r.bottom + 8 : Math.max(72, r.top - h - 8), width: w, maxHeight: window.innerHeight - 92 });
  };
  const openTap = (zone: number, tab: 'ag' | 'midi', e: MouseEvent<HTMLElement>) => {
    place(e, 340, tab === 'ag' ? 210 : 390);
    const id = `tap${zone}` as PanelId;
    setOpen(o => (o === id && tapTab === tab ? null : id)); setTapTab(tab);
  };
  const toggle = (p: PanelId, e: MouseEvent<HTMLElement>) => { place(e, p === 'strings' ? 780 : p === 'neck' ? 260 : 360, p === 'strings' ? 620 : p === 'neck' ? 130 : 440); setOpen(o => o === p ? null : p); };
  const zoneIdx = open?.startsWith('tap') ? Number(open.slice(3)) : -1;
  const zone = zones[zoneIdx];
  const setZone = (patch: Partial<Zone>, cmds: Command[]) => {
    setZones(zs => zs.map((z, i) => i === zoneIdx ? { ...z, ...patch } : z)); onSend(cmds);
  };
  const agText = (z: Zone) => z.mode === 1 ? PLATE_SOUNDS[z.sound] ?? '' : TAP_MODES[z.mode] ?? '';

  return <div className="home-stage" onClick={e => { if (e.target === e.currentTarget) setOpen(null); }}>
    <div className="guitar-wrap">
      <img className="guitar-line" src={guitarLine} alt="" draggable={false} decoding="sync" fetchPriority="high" style={{ top: fy(268), height: `${(548 / FH) * 100}%` }} />

      <span className="hp-rowlabel" style={{ left: fx(398), top: fy(190) }}>to AG</span>
      <span className="hp-rowlabel" style={{ left: fx(398), top: fy(245) }}>to MIDI</span>
      {RINGS.map(({ zone: zi, x }) => {
        const z = zones[zi];
        if (!z) return null;
        return <div key={zi} className="hp-col">
          <span className="hp-colnum" style={{ left: fx(x), top: fy(150) }}>{zi + 1}</span>
          <Button variant="ghost" type="button" className={cn('hp-btn hp-cell', open === `tap${zi}` && tapTab === 'ag' && 'on')} style={{ left: fx(x), top: fy(190) }} aria-label={`敲击区 ${zi + 1} to AG`} onClick={e => openTap(zi, 'ag', e)}>{agText(z)}</Button>
          <Button variant="ghost" type="button" className={cn('hp-btn hp-cell', open === `tap${zi}` && tapTab === 'midi' && 'on', !z.midiOn && 'dim')} style={{ left: fx(x), top: fy(245) }} aria-label={`敲击区 ${zi + 1} to MIDI`} onClick={e => openTap(zi, 'midi', e)}>{z.midiOn ? `Note ${z.note}` : 'OFF'}</Button>
          <i className="hp-lead" style={{ left: fx(x), top: fy(266), height: `${((RING_Y - RING_R - 4 - 266) / FH) * 100}%` }} />
          <Button variant="ghost" type="button" className={cn('hp-ring', open === `tap${zi}` && 'on')} style={{ left: fx(x), top: fy(RING_Y), width: `${((RING_R * 2) / FW) * 100}%` }} aria-label={`敲击区 ${zi + 1}`} onClick={e => openTap(zi, 'ag', e)} />
        </div>;
      })}

      <Button variant="ghost" type="button" className={cn('hp-btn hp-tag', open === 'midi' && 'on')} style={{ left: fx(258), top: fy(551) }} onClick={e => toggle('midi', e)}><MidiDin />MIDI 模式</Button>
      <Button variant="ghost" type="button" className={cn('hp-btn hp-tag', open === 'strings' && 'on')} style={{ left: fx(572), top: fy(629) }} onClick={e => toggle('strings', e)}><SlidersHorizontal />琴弦调整</Button>
      <Button variant="ghost" type="button" className={cn('hp-btn hp-tag', open === 'neck' && 'on')} style={{ left: fx(1178), top: fy(464) }} onClick={e => toggle('neck', e)}><Guitar />指板调整</Button>

      {zone && <Panel title={`敲击区 ${zoneIdx + 1} · ${tapTab === 'ag' ? 'to AG' : 'to MIDI'}`} className="hp-tap" style={anchor} onClose={() => setOpen(null)}>
        {tapTab === 'ag' ? <>
          <Field label="模式"><select className="hp-select" value={zone.mode} onChange={e => setZone({ mode: +e.target.value }, [tapZoneMode(zoneIdx, +e.target.value), tapRefresh])}>{TAP_MODE_ORDER.map(i => <option key={i} value={i}>{TAP_MODES[i]}</option>)}</select></Field>
          {zone.mode === 1 && <Field label="音色"><select className="hp-select" value={zone.sound} onChange={e => setZone({ sound: +e.target.value }, [tapZoneSound(zoneIdx, +e.target.value), tapRefresh])}>{PLATE_SOUNDS.map((m, i) => <option key={m} value={i}>{m}</option>)}</select></Field>}

        </> : <>
          <div className="hp-row"><span className="hp-label">发送 MIDI</span><Toggle label="发送 MIDI" on={zone.midiOn} onChange={v => setZone({ midiOn: v }, [tapMidiEnable(zoneIdx, v)])} /></div>
          <Field label="触发方式"><Seg label="触发方式" items={TAP_TRIGGERS.map((t, i) => ({ v: i, t }))} value={zone.trigger} onChange={v => setZone({ trigger: v }, [tapMidiTrigger(zoneIdx, v)])} /></Field>
          <Field label="音符编号" value={`${zone.note} · ${noteName(zone.note)}`}><Slider label="音符编号" min={0} max={127} value={zone.note} onCommit={v => setZone({ note: v }, [tapMidiNote(zoneIdx, v)])} /></Field>
          <Field label="MIDI 通道（共用）"><select className="hp-select" value={midi.channel} onChange={e => { const ch = +e.target.value; setMidi(m => ({ ...m, channel: ch })); onSend([midiOutputChannel(ch)]); }}><option value={0}>分弦多通道</option>{Array.from({ length: 16 }, (_, i) => <option key={i} value={i + 1}>通道 {i + 1}</option>)}</select></Field>
          <Field label="最大力度限制（三区共用）" value={velMax}><Slider label="最大力度限制" min={0} max={127} value={velMax} onCommit={v => { setVelMax(v); onSend([tapVelocityMax(v), tapRefresh]); }} /></Field>
        </>}
      </Panel>}

      {open === 'midi' && <Panel title="MIDI 模式" className="hp-midi" style={anchor} onClose={() => setOpen(null)}>
        <h3 className="hp-section-title">输出模式</h3>
        <div className="hp-row"><span className="hp-label">本地控制开关</span><Toggle label="本地控制开关" on={midi.local} onChange={v => { setMidi(m => ({ ...m, local: v })); onSend([midiLocalControl(v)]); }} /></div>
        <Seg label="输出模式" items={[{ v: 0, t: '标准 MIDI' }, { v: 1, t: 'MPE' }]} value={midi.mpe ? 1 : 0} onChange={v => { setMidi(m => ({ ...m, mpe: v === 1 })); onSend([mpeMode(v === 1)]); }} />
        {!midi.mpe ? <Field label="MIDI 通道"><select className="hp-select" value={midi.channel} onChange={e => { const ch = +e.target.value; setMidi(m => ({ ...m, channel: ch })); onSend([midiOutputChannel(ch)]); }}>
          <option value={0}>分弦多通道</option>{Array.from({ length: 16 }, (_, i) => <option key={i} value={i + 1}>通道 {i + 1}</option>)}</select></Field> :
          <Field label="弯音范围"><Seg label="弯音范围" items={[{ v: 12, t: '±12 半音' }, { v: 24, t: '±24 半音' }] as const} value={midi.bend} onChange={v => { setMidi(m => ({ ...m, bend: v })); onSend([pitchBendRange(v)]); }} /></Field>}
        <h3 className="hp-section-title">Clock 设置</h3>
        <div className="hp-row"><span className="hp-label">硬件 Clock</span><Toggle label="硬件 Clock" on={midi.clockOn} onChange={v => { setMidi(m => ({ ...m, clockOn: v })); onSend([midiClockMode(v ? midi.clock : 0)]); }} /></div>
        <Field label="Clock 模式"><select className="hp-select" value={midi.clock} disabled={!midi.clockOn} onChange={e => { const clock = +e.target.value; setMidi(m => ({ ...m, clock })); if (midi.clockOn) onSend([midiClockMode(clock)]); }}>{[1, 2, 3].map(i => <option key={i} value={i}>{CLOCK_MODES[i]}</option>)}</select></Field>
      </Panel>}

      {open === 'neck' && <Panel title="指板调整" className="hp-neck" style={anchor} onClose={() => setOpen(null)}>
        <div className="hp-locked"><Lock size={16} /><span>该功能暂未开放</span></div>
      </Panel>}

      <div className="fx-preview" style={{ left: fx(1053), top: fy(729), width: `${(513 / FW) * 100}%`, height: `${(218 / FH) * 100}%` }}>
        <div className="fx-preview-head"><span>效果器</span><Button variant="ghost" className="fx-open" onClick={onOpenEffects}><Maximize2 />展开</Button></div>
        <div className="fx-preview-chain">{chain.map((c, i) => <Button variant="ghost" type="button" key={i} className={cn('fx-chain-mini', !c.page && 'empty')} title={c.name || '空槽位'} aria-label={`展开效果器槽位 ${i + 1}`} onClick={onOpenEffects}>
          <div className="fx-mini-face">{c.page ? <ScaledDevice page={c.page} values={c.values} enabled={c.on} box="fit" fitPadding={4} /> : <span>＋</span>}</div>
          <span className="fx-mini-label">Slot {i}</span>
        </Button>)}</div>
      </div>
    </div>
    {/* Outside the scaled frame: the frame's size containment would otherwise trap this centred fixed card. */}
      {open === 'strings' && <CurvePanel value={curve} onChange={setCurve} style={anchor} onCommit={onWriteCurve} onClose={() => setOpen(null)} />}
  </div>;
}
