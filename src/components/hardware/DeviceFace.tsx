import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type React from 'react';
import { Knob } from '@/components/Knob';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { formatMapped, type EffectPage, type MapKind } from '@/config/effects';
import { findOnOffKnobIndex } from '@/config/categories';
import { getSkin, type Skin } from '@/config/deviceSkins';
import { cn } from '@/lib/utils';
import tolex from '@/assets/hw/tolex.webp';
import gold from '@/assets/hw/gold.webp';
import grill from '@/assets/hw/grill.webp';
import cabGrill from '@/assets/hw/cabgrill.webp';
import footImg from '@/assets/hw/foot.webp';
import './hardware.css';

/** Every texture used by any device: decoded once at start-up so switching models never waits. */
export const HARDWARE_TEXTURES = [tolex, gold, grill, cabGrill, footImg];
export function usePreloadHardware() {
  useEffect(() => {
    for (const src of HARDWARE_TEXTURES) {
      const img = new Image();
      img.src = src;
      void img.decode?.().catch(() => undefined);
    }
  }, []);
}

const TEX = { '--tex-tolex': `url(${tolex})`, '--tex-gold': `url(${gold})`, '--tex-grill': `url(${grill})`, '--tex-cab': `url(${cabGrill})` } as React.CSSProperties;

type Props = {
  page: EffectPage;
  values: number[];
  enabled: boolean;
  interactive?: boolean;
  onChange?: (index: number, value: number) => void;
  onToggle?: () => void;
  /** The device's own switch position, independent of the slot switch. */
  switchOn?: boolean;
};

function Screws() {
  return <><i className="df-screw s-tl"/><i className="df-screw s-tr"/><i className="df-screw s-bl"/><i className="df-screw s-br"/></>;
}
function Corners() {
  return <><i className="df-corner c-tl"/><i className="df-corner c-tr"/><i className="df-corner c-bl"/><i className="df-corner c-br"/></>;
}
function Logo({ skin }: { skin: Skin }) {
  return <span className={cn('df-logo', `logo-${skin.logoStyle}`)}>{skin.logo}</span>;
}

/** Two-position parameters get a toggle switch, stepped ones a selector; everything else is a knob. */
type Choice = { value: number; label: string };
const STEP3 = (a: string, b: string, c: string): Choice[] => [{ value: 0, label: a }, { value: 128, label: b }, { value: 255, label: c }];
function toggleLabels(m: MapKind): [string, string] | null {
  if (m.kind === 'onoff') return ['ON', 'OFF'];
  if (m.kind === 'lowType') return ['CUT', 'SHELF'];
  if (m.kind === 'highType') return ['CUT', 'SHELF'];
  return null;
}
function choices(m: MapKind): Choice[] | null {
  if (m.kind === 'enum') return m.options;
  if (m.kind === 'rollOff') return STEP3('-6dB/OCT', '-12dB/OCT', '-24dB/OCT');
  if (m.kind === 'lookahead') return STEP3('64', '128', '256');
  return null;
}
/** Selector value for a raw byte: exact option, else the stepped bucket the firmware reads it as. */
function choiceValue(m: MapKind, opts: Choice[], raw: number): number {
  if (opts.some(o => o.value === raw)) return raw;
  if (m.kind === 'rollOff' || m.kind === 'lookahead') return raw < 85 ? 0 : raw < 170 ? 128 : 255;
  return opts[0]?.value ?? raw;
}
/** Outer size of a face in design px; cabinets carry a side controller outside the box. */
export const CAB_CTRL_W = 150;
/** Height a footswitch takes; devices without their own on/off byte get no footswitch and a shorter case. */
const FOOT_SPACE = 104;
export function hasOwnSwitch(page: EffectPage) { return findOnOffKnobIndex(page) >= 0; }
export function faceSize(skin: Skin, page: EffectPage) {
  const cab = skin.body === 'cab412' || skin.body === 'cab212';
  const pedal = skin.body === 'pedal' || skin.body === 'pedal-wide';
  return { w: skin.w + (cab ? CAB_CTRL_W + 24 : 0), h: skin.h - (pedal && !hasOwnSwitch(page) ? FOOT_SPACE : 0) };
}

/** EQ bands: CUT shows only cut freq + roll off, SHELF only shelf gain + freq (type byte < 128 = CUT). */
function eqHidden(page: EffectPage, values: number[], name: string): boolean {
  const band = (type: string) => { const i = page.knobs.findIndex(k => k.name === type); return i < 0 ? null : (values[i] ?? page.knobs[i]?.initial ?? 0) < 128 ? 'cut' : 'shelf'; };
  const m = /^(Low|Hi) (cut roll off|cut freq|shelf gain|shelf freq)$/.exec(name);
  if (!m) return false;
  const mode = band(`${m[1]} type`);
  if (!mode) return false;
  return m[2]!.startsWith('cut') ? mode === 'shelf' : mode === 'cut';
}

/** Splits camelCase / underscore parameter names into words so labels can wrap instead of clipping. */
export function prettyName(name: string): string {
  return name.replace(/_/g, ' ').replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/\s+/g, ' ').trim();
}

export function DeviceFace({ page, values, enabled, interactive = false, onChange, onToggle, switchOn }: Props) {
  const own = switchOn ?? enabled;
  const skin = getSkin(page.id);
  const onIndex = findOnOffKnobIndex(page);
  const controls = page.knobs.map((knob, index) => ({ knob, index })).filter(c => c.index !== onIndex && !eqHidden(page, values, c.knob.name));
  const dials = controls.filter(c => !toggleLabels(c.knob.map) && !choices(c.knob.map));
  const pickers = controls.filter(c => toggleLabels(c.knob.map) || choices(c.knob.map));
  const set = (i: number, v: number) => onChange?.(i, v);

  const dial = ({ knob, index }: (typeof controls)[number], size = skin.knob) => {
    const value = values[index] ?? knob.initial;
    return <Knob key={index} label={prettyName(knob.name)} value={value} initial={knob.initial} size={size} silk={skin.silk}
      display={formatMapped(knob.name, value, knob.map)} format={v => formatMapped(knob.name, v, knob.map)} onChange={v => set(index, v)}/>;
  };
  const picker = ({ knob, index }: (typeof controls)[number]) => {
    const value = values[index] ?? knob.initial;
    const labels = toggleLabels(knob.map);
    if (labels) {
      const up = value < 128;
      return <div className="df-picker" key={index}><span className="df-ctl-label">{prettyName(knob.name)}</span>
        <button type="button" role="switch" aria-checked={up} aria-label={knob.name} className={cn('df-toggle', up && 'on')} onClick={() => set(index, up ? 255 : 0)}>
          <small>{labels[0]}</small><i/><small>{labels[1]}</small></button></div>;
    }
    const opts = choices(knob.map);
    if (!opts) return null;
    return <div className="df-picker" key={index}><span className="df-ctl-label">{prettyName(knob.name)}</span>
      <Select value={String(choiceValue(knob.map, opts, value))} onValueChange={v => set(index, Number(v))}><SelectTrigger aria-label={knob.name}><SelectValue/></SelectTrigger>
        <SelectContent>{opts.map(o => <SelectItem key={o.value} value={String(o.value)}>{o.label}</SelectItem>)}</SelectContent></Select></div>;
  };
  const toggleable = !!onToggle;
  const ownSwitch = onIndex >= 0;

  const style = { ...TEX, width: skin.w, height: faceSize(skin, page).h, '--dev-color': skin.color ?? '#333', '--silk': skin.silk, '--piping': skin.piping ?? '#bfbfbf' } as React.CSSProperties;
  const cls = cn('device-face', `df-${skin.body}`, skin.panel && `panel-${skin.panel}`, skin.grill && `grill-${skin.grill}`, !enabled && 'is-off');

  if (skin.body === 'head') return <div className={cls} style={style} inert={!interactive}>
    <div className="df-tolex"/><Corners/>
    <div className="df-panel">
      <i className="df-panel-screw l"/><i className="df-panel-screw r"/>
      <div className="df-dials">{dials.map(c => dial(c))}{pickers.map(picker)}</div>
      <button type="button" className={cn('df-rocker', own && 'on')} aria-label="电源 / 旁通" aria-pressed={own} disabled={!toggleable} onClick={onToggle}><i/></button>
    </div>
    <div className="df-grill"><Logo skin={skin}/>{skin.model && <span className="df-badge">{skin.model}</span>}</div>
  </div>;

  if (skin.body === 'cab412' || skin.body === 'cab212') {
    const cones = skin.body === 'cab412' ? 4 : 2;
    const size = faceSize(skin, page);
    return <div className="df-cab-rig" style={{ ...style, width: size.w, height: size.h }} inert={!interactive}>
      <div className={cls} style={{ width: skin.w, height: skin.h }}>
        <div className="df-tolex"/><Corners/>
        <div className="df-grill"><div className="df-cones">{Array.from({ length: cones }, (_, i) => <i key={i}/>)}</div><Logo skin={skin}/></div>
      </div>
      <div className={cn('df-cab-ctrl', !enabled && 'is-off')} style={{ width: CAB_CTRL_W }}>
        <Screws/>
        <span className="df-ctl-title">{skin.model ?? 'CAB'}</span>
        {dials.map(c => dial(c, 64))}
        <button type="button" className={cn('df-rocker small', own && 'on')} aria-label="启用箱体" aria-pressed={own} disabled={!toggleable} onClick={onToggle}><i/></button>
        <span className="df-ctl-label">POWER</span>
      </div>
    </div>;
  }

  return <div className={cls} style={style} inert={!interactive}>
    <div className="df-paint"/><Screws/>
    {ownSwitch && <i className={cn('df-jewel', enabled && 'lit')}/>}
    <div className="df-dials">{dials.map(c => dial(c))}</div>
    {pickers.length === 2 ? <div className="df-bottom">{picker(pickers[0]!)}<div className="df-label"><Logo skin={skin}/>{skin.model && <small>{skin.model}</small>}</div>{picker(pickers[1]!)}</div> : <>
      {pickers.length > 0 && <div className="df-pickers">{pickers.map(picker)}</div>}
      <div className="df-label"><Logo skin={skin}/>{skin.model && <small>{skin.model}</small>}</div></>}
    {ownSwitch && <button type="button" className="df-foot" aria-label="踩钉开关" aria-pressed={own} disabled={!toggleable} onClick={onToggle}><img src={footImg} alt="" draggable={false} decoding="sync"/></button>}
  </div>;
}

/** Renders a device at a uniform scale so it fits a box; slot miniatures and the editor share the same DOM. */
export function ScaledDevice({ page, box, fitPadding = 48, ...rest }: Props & { box: { w: number; h: number } | 'fit'; fitPadding?: number }) {
  const size = faceSize(getSkin(page.id), page);
  const ref = useRef<HTMLDivElement>(null);
  const [fit, setFit] = useState<number | null>(null);
  useLayoutEffect(() => {
    if (box !== 'fit') return;
    const el = ref.current?.parentElement;
    if (!el) return;
    const measure = () => { const r = { width: el.clientWidth, height: el.clientHeight }; setFit(Math.max(0.01, Math.min(1.15, (r.width - fitPadding) / size.w, (r.height - fitPadding) / size.h))); };
    measure();
    const ro = new ResizeObserver(measure); ro.observe(el);
    return () => ro.disconnect();
  }, [box, size.w, size.h, fitPadding]);
  const scale = box === 'fit' ? fit ?? 1 : Math.min(box.w / size.w, box.h / size.h);
  return <div ref={ref} className="scaled-device" style={{ width: size.w * scale, height: size.h * scale, visibility: box === 'fit' && fit === null ? 'hidden' : undefined }}>
    <div style={{ transform: `scale(${scale})`, transformOrigin: '0 0' }}><DeviceFace page={page} {...rest}/></div>
  </div>;
}
