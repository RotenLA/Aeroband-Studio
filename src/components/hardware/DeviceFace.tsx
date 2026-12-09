import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type React from 'react';
import { Knob } from '@/components/Knob';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { formatMapped, isEnum, isSwitch, type EffectPage } from '@/config/effects';
import { findOnOffKnobIndex } from '@/config/categories';
import { getSkin, type Skin } from '@/config/deviceSkins';
import { cn } from '@/lib/utils';
import tolex from '@/assets/hw/tolex.webp';
import gold from '@/assets/hw/gold.webp';
import grill from '@/assets/hw/grill.webp';
import cabGrill from '@/assets/hw/cabgrill.webp';
import footImg from '@/assets/hw/foot.webp';
import knobImg from '@/assets/hw/knob.webp';
import './hardware.css';

/** Every texture used by any device: decoded once at start-up so switching models never waits. */
export const HARDWARE_TEXTURES = [tolex, gold, grill, cabGrill, footImg, knobImg];
export function usePreloadHardware() {
  useEffect(() => {
    for (const src of HARDWARE_TEXTURES) {
      const img = new Image();
      img.decoding = 'async';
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

export function DeviceFace({ page, values, enabled, interactive = false, onChange, onToggle }: Props) {
  const skin = getSkin(page.id);
  const onIndex = findOnOffKnobIndex(page);
  const controls = page.knobs.map((knob, index) => ({ knob, index })).filter(c => c.index !== onIndex);
  const dials = controls.filter(c => !isSwitch(c.knob.map) && !isEnum(c.knob.map));
  const pickers = controls.filter(c => isSwitch(c.knob.map) || isEnum(c.knob.map));
  const set = (i: number, v: number) => onChange?.(i, v);

  const dial = ({ knob, index }: (typeof controls)[number], size = skin.knob) => {
    const value = values[index] ?? knob.initial;
    return <Knob key={index} label={knob.name} value={value} initial={knob.initial} size={size} silk={skin.silk}
      display={formatMapped(knob.name, value, knob.map)} format={v => formatMapped(knob.name, v, knob.map)} onChange={v => set(index, v)}/>;
  };
  const picker = ({ knob, index }: (typeof controls)[number]) => {
    const value = values[index] ?? knob.initial;
    if (isSwitch(knob.map)) return <button type="button" key={index} className={cn('df-toggle', value < 128 && 'on')} onClick={() => set(index, value < 128 ? 255 : 0)}><i/><span>{knob.name}</span></button>;
    if (!isEnum(knob.map)) return null;
    return <div className="df-picker" key={index}><span>{knob.name}</span>
      <Select value={String(value)} onValueChange={v => set(index, Number(v))}><SelectTrigger aria-label={knob.name}><SelectValue/></SelectTrigger>
        <SelectContent>{knob.map.options.map(o => <SelectItem key={o.value} value={String(o.value)}>{o.label}</SelectItem>)}</SelectContent></Select></div>;
  };
  const toggleable = onIndex >= 0;

  const style = { ...TEX, width: skin.w, height: skin.h, '--dev-color': skin.color ?? '#333', '--silk': skin.silk, '--piping': skin.piping ?? '#bfbfbf' } as React.CSSProperties;
  const cls = cn('device-face', `df-${skin.body}`, skin.panel && `panel-${skin.panel}`, skin.grill && `grill-${skin.grill}`, !enabled && 'is-off');

  if (skin.body === 'head') return <div className={cls} style={style} inert={!interactive}>
    <div className="df-tolex"/><Corners/>
    <div className="df-panel">
      <i className="df-panel-screw l"/><i className="df-panel-screw r"/>
      <div className="df-dials">{dials.map(c => dial(c))}</div>
      <button type="button" className={cn('df-rocker', enabled && 'on')} aria-label="电源 / 旁通" aria-pressed={enabled} disabled={!toggleable} onClick={onToggle}><i/></button>
    </div>
    <div className="df-grill"><Logo skin={skin}/>{skin.model && <span className="df-badge">{skin.model}</span>}</div>
  </div>;

  if (skin.body === 'cab412' || skin.body === 'cab212') {
    const cones = skin.body === 'cab412' ? 4 : 2;
    return <div className={cls} style={style} inert={!interactive}>
      <div className="df-tolex"/><Corners/>
      <div className="df-grill"><div className="df-cones">{Array.from({ length: cones }, (_, i) => <i key={i}/>)}</div><Logo skin={skin}/></div>
      <div className="df-cab-plate">
        {dials.map(c => dial(c, skin.knob))}
        <button type="button" className={cn('df-rocker small', enabled && 'on')} aria-label="启用箱体" aria-pressed={enabled} disabled={!toggleable} onClick={onToggle}><i/></button>
      </div>
    </div>;
  }

  return <div className={cls} style={style} inert={!interactive}>
    <div className="df-paint"/><Screws/>
    <i className="df-jack l"/><i className="df-jack r"/>
    <i className={cn('df-jewel', enabled && 'lit')}/>
    <div className="df-dials">{dials.map(c => dial(c))}</div>
    {pickers.length > 0 && <div className="df-pickers">{pickers.map(picker)}</div>}
    <div className="df-label"><Logo skin={skin}/>{skin.model && <small>{skin.model}</small>}</div>
    <button type="button" className="df-foot" aria-label="踩钉旁通" aria-pressed={!enabled} onClick={toggleable ? onToggle : undefined}><img src={footImg} alt="" draggable={false}/></button>
  </div>;
}

/** Renders a device at a uniform scale so it fits a box; slot miniatures and the editor share the same DOM. */
export function ScaledDevice({ page, box, ...rest }: Props & { box: { w: number; h: number } | 'fit' }) {
  const skin = getSkin(page.id);
  const ref = useRef<HTMLDivElement>(null);
  const [fit, setFit] = useState(1);
  useLayoutEffect(() => {
    if (box !== 'fit') return;
    const el = ref.current?.parentElement;
    if (!el) return;
    const measure = () => { const r = el.getBoundingClientRect(); setFit(Math.max(0.3, Math.min(1.15, (r.width - 48) / skin.w, (r.height - 48) / skin.h))); };
    measure();
    const ro = new ResizeObserver(measure); ro.observe(el);
    return () => ro.disconnect();
  }, [box, skin.w, skin.h]);
  const scale = box === 'fit' ? fit : Math.min(box.w / skin.w, box.h / skin.h);
  return <div ref={ref} className="scaled-device" style={{ width: skin.w * scale, height: skin.h * scale }}>
    <div style={{ transform: `scale(${scale})`, transformOrigin: '0 0' }}><DeviceFace page={page} {...rest}/></div>
  </div>;
}
