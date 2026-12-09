import { useState } from 'react';
import type React from 'react';
import { ArrowLeft, ArrowRight, Plus, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { Knob } from '@/components/Knob';
import { EffectTab } from '@/components/EffectTab';
import { EFFECT_PAGES, TILE1_ALGOS, TILE1_ALGO_PAGES, formatMapped, isSwitch, isEnum, type EffectPage } from '@/config/effects';
import { findOnOffKnobIndex, algoDisplayName } from '@/config/categories';
import { getDeviceMeta } from '@/config/deviceMeta';
import { cn } from '@/lib/utils';
import paint from '@/assets/pedal-paint.jpg';
import miniAmp from '@/assets/hw/mini-amp.webp';
import miniCab from '@/assets/hw/mini-cab.webp';
import miniGreen from '@/assets/hw/mini-green.webp';
import miniRed from '@/assets/hw/mini-red.webp';
import miniBlue from '@/assets/hw/mini-blue.webp';
import miniPurple from '@/assets/hw/mini-purple.webp';
import miniRack from '@/assets/hw/mini-rack.webp';
import tolex from '@/assets/hw/tolex.webp';
import gold from '@/assets/hw/gold.webp';
import grill from '@/assets/hw/grill.webp';
import cabGrill from '@/assets/hw/cabgrill.webp';
import footImg from '@/assets/hw/foot.webp';

interface Props {
  order: number[];
  activeModel: Record<number,string>;
  values: Record<string,number[]>;
  onOrderChange: (order:number[]) => void;
  onModelChange: (category:number,page:string) => void;
  onChange: (page:string,index:number,value:number) => void;
}

function appearance(page?: EffectPage) {
  if (!page) return 'empty';
  const kind=getDeviceMeta(page.id).kind;
  if(kind==='amp' || kind==='cab') return kind;
  if(page.id==='ts808') return 'drive';
  if(kind==='stomp') return 'dist';
  if(kind==='rack-reverb') return 'space';
  if(kind==='rack-delay' || kind==='modulation') return 'mod';
  return 'rack';
}

const MINI: Record<string,string> = { amp: miniAmp, cab: miniCab, drive: miniGreen, dist: miniRed, mod: miniBlue, space: miniPurple, rack: miniRack };

export function MiniDevice({page}: {page:EffectPage}) {
  const kind=appearance(page);
  return <div className={cn('mini-device',`mini-${kind}`)} aria-hidden="true">
    <img src={MINI[kind] ?? miniRack} alt="" draggable={false}/>
    <strong>{page.title.replace(/\s*\(.*/, '')}</strong>
  </div>;
}

export function StudioEditor({order,activeModel,values,onOrderChange,onModelChange,onChange}:Props) {
  const [selected,setSelected]=useState(0);
  const [overview,setOverview]=useState(false);
  const category=order[selected] ?? 0;
  const modelIds=TILE1_ALGO_PAGES[category] ?? [];
  const page=EFFECT_PAGES.find(p=>p.id===(activeModel[category] ?? modelIds[0]));
  const params=page ? values[page.id] ?? page.knobs.map(k=>k.initial) : [];
  const onIndex=page ? findOnOffKnobIndex(page) : -1;
  const enabled=page ? onIndex<0 || params[onIndex]===0 : false;
  const kind=appearance(page);
  const toggle=()=>{if(page && onIndex>=0) onChange(page.id,onIndex,enabled?255:0);};
  const changeCategory=(value:string)=>{
    const next=Array.from({length:Math.max(order.length,selected+1)},(_,i)=>order[i] ?? 0);
    next[selected]=Number(value);
    onOrderChange(next);
  };
  const remove=()=>{const next=[...order];next[selected]=0;while(next.length && next[next.length-1]===0) next.pop();onOrderChange(next);};
  const move=(direction:number)=>{const target=selected+direction;if(target<0 || target>=5)return;const next=Array.from({length:Math.max(order.length,selected+1,target+1)},(_,i)=>order[i] ?? 0);[next[selected],next[target]]=[next[target] ?? 0,next[selected] ?? 0];onOrderChange(next);setSelected(target);};
  const chooseModel=(id:string)=>{
    const nextPage=EFFECT_PAGES.find(p=>p.id===id);
    if(!nextPage)return;
    onModelChange(category,id);
    const index=findOnOffKnobIndex(nextPage);
    if(index>=0) onChange(id,index,0);
  };
  const renderControl=(index:number)=>{
    if(!page)return null;
    const knob=page.knobs[index];if(!knob || index===onIndex)return null;
    const value=params[index] ?? knob.initial;
    if(isSwitch(knob.map)) return <label className="pedal-control" key={index}><span>{knob.name}</span><Switch checked={value<128} onCheckedChange={v=>onChange(page.id,index,v?0:255)}/><small>{value<128?'ON':'OFF'}</small></label>;
    if(isEnum(knob.map))return <div className="pedal-control" key={index}><span>{knob.name}</span><Select value={String(value)} onValueChange={v=>onChange(page.id,index,Number(v))}><SelectTrigger><SelectValue/></SelectTrigger><SelectContent>{knob.map.options.map(o=><SelectItem key={o.value} value={String(o.value)}>{o.label}</SelectItem>)}</SelectContent></Select></div>;
    return <Knob key={index} label={knob.name} value={value} initial={knob.initial} size={88} display={formatMapped(knob.name,value,knob.map)} format={v=>formatMapped(knob.name,v,knob.map)} onChange={v=>onChange(page.id,index,v)}/>;
  };

  return <div className="studio-editor">
    <section className="signal-chain" aria-label="五槽位效果链">
      <span className="signal-end">INPUT</span>
      <div className="slot-track">
        {Array.from({length:5},(_,slot)=>{
          const cat=order[slot] ?? 0;
          const id=activeModel[cat] ?? TILE1_ALGO_PAGES[cat]?.[0];
          const p=EFFECT_PAGES.find(p=>p.id===id);
          const off=p?findOnOffKnobIndex(p):-1;
          const isOn=p && (off<0 || (values[p.id]?.[off] ?? p.knobs[off]?.initial)===0);
          return <Button key={slot} variant="ghost" className={cn('chain-slot',slot===selected && !overview && 'is-selected',p && !isOn && 'is-bypassed')} aria-label={`Slot ${slot}${p ? ` ${p.title}`:' 空槽位'}`} aria-pressed={slot===selected && !overview} onClick={()=>{setSelected(slot);setOverview(false);}}>
            {p?<MiniDevice page={p}/>:<div className="empty-slot"><Plus/><small>EMPTY</small></div>}
            <span className="slot-caption"><i className={cn('status-led',isOn && 'lit')}/>Slot {slot}</span>
          </Button>;
        })}
      </div><span className="signal-end">OUTPUT</span>
    </section>
    <div className="editor-toolbar">
      <Button variant="ghost" size="sm" onClick={()=>setOverview(v=>!v)}><ArrowLeft/>{overview?'返回调参':'效果链'}</Button>
      <span className="toolbar-model">{page?.title ?? 'EMPTY'}<span> / {category?algoDisplayName(category):'插入效果'} · SLOT {selected}</span></span>
      <div className="toolbar-actions">
        <Select value={String(category)} onValueChange={changeCategory}><SelectTrigger aria-label="效果类型"><SelectValue placeholder="添加效果"/></SelectTrigger><SelectContent><SelectItem value="0">空槽位</SelectItem>{TILE1_ALGOS.map(a=><SelectItem key={a.id} value={String(a.id)} disabled={order.includes(a.id) && a.id!==category}>{a.name}</SelectItem>)}</SelectContent></Select>
        {modelIds.length>1 && page && <Select value={page.id} onValueChange={chooseModel}><SelectTrigger aria-label="更换模型"><SelectValue/></SelectTrigger><SelectContent>{modelIds.map(id=>{const p=EFFECT_PAGES.find(p=>p.id===id);return p?<SelectItem key={id} value={id}>{p.title}</SelectItem>:null;})}</SelectContent></Select>}
        {page && <><Button variant="ghost" size="icon" title="向前移动" aria-label="向前移动" disabled={selected===0} onClick={()=>move(-1)}><ArrowLeft/></Button><Button variant="ghost" size="icon" title="向后移动" aria-label="向后移动" disabled={selected===4} onClick={()=>move(1)}><ArrowRight/></Button><Button variant="ghost" size="icon" title="移除效果" aria-label="移除效果" onClick={remove}><X/></Button><label className="enable-control">启用<Switch aria-label="启用当前效果" disabled={onIndex<0} checked={enabled} onCheckedChange={toggle}/></label></>}
      </div>
    </div>
    <main className="modulation-stage">
      {overview ? <div className="overview-devices">{Array.from({length:5},(_,slot)=>{const cat=order[slot] ?? 0;const id=activeModel[cat] ?? TILE1_ALGO_PAGES[cat]?.[0];const p=EFFECT_PAGES.find(p=>p.id===id);return <Button key={slot} variant="ghost" className="overview-item" onClick={()=>{setSelected(slot);setOverview(false);}}>{p?<MiniDevice page={p}/>:<Plus/>}<span>Slot {slot}</span><strong>{p?.title ?? 'EMPTY'}</strong></Button>;})}</div> : page ? <>
        <div className="stage-model-label"><h2>{page.title}</h2><p>{algoDisplayName(category)}</p><span/></div>
        <div className={cn('hardware-device',`hardware-${kind}`,page.knobs.length>7 && 'hardware-wide',!enabled && 'hardware-bypassed')} style={{'--tex-tolex':`url(${tolex})`,'--tex-gold':`url(${gold})`,'--tex-grill':`url(${grill})`,'--tex-cab':`url(${cabGrill})`} as React.CSSProperties}>
          {(kind!=='amp' && kind!=='cab') && <img src={paint} alt="" className="paint-texture"/>}<i className="relic-wear"/>{(kind==='amp'||kind==='cab') && <><i className="corner c-tl"/><i className="corner c-tr"/><i className="corner c-bl"/><i className="corner c-br"/></>}
          <i className="chassis-screw screw-tl"/><i className="chassis-screw screw-tr"/><i className="chassis-screw screw-bl"/><i className="chassis-screw screw-br"/>
          <i className={cn('jewel-led',enabled && 'lit')}/>
          {kind==='amp' && <><div className="amp-handle"/><div className="amp-grille"><strong>{getDeviceMeta(page.id).brand}</strong></div></>}
          {kind==='cab' && <div className="cab-grille"><strong>{getDeviceMeta(page.id).brand}</strong><span>{getDeviceMeta(page.id).cabConfig}</span><div className="speaker-pair"><i/><i/><i/><i/></div></div>}
          <div className="hardware-controls">{kind==='amp' && <div className="amp-power" aria-hidden="true"><span>POWER</span><i className={cn(enabled && 'on')}/></div>}{page.groups ? <EffectTab page={page} values={params} onChange={(i,v)=>onChange(page.id,i,v)} embedded/>:page.knobs.map((_,index)=>renderControl(index))}</div>
          <div className="device-name"><h3>{page.title}</h3><span>{algoDisplayName(category)}</span></div>
          {onIndex>=0 && <div className="foot-control"><Button className="foot-switch" variant="ghost" aria-label="踩钉旁通" aria-pressed={!enabled} title={enabled?'旁通':'启用'} onClick={toggle}><img src={footImg} alt="" draggable={false}/></Button><span>{enabled?'BYPASS':'BYPASSED'}</span></div>}
          {kind!=='amp' && kind!=='cab' && <><i className="jack jack-l"/><i className="jack jack-r"/><span className="jack-label jack-input">INPUT</span><span className="jack-label jack-output">OUTPUT</span></>}
        </div>
      </> : <div className="empty-stage"><Plus/><h2>Slot {selected}</h2><Select value="0" onValueChange={changeCategory}><SelectTrigger aria-label="插入效果"><SelectValue placeholder="插入效果"/></SelectTrigger><SelectContent><SelectItem value="0">选择效果</SelectItem>{TILE1_ALGOS.map(a=><SelectItem key={a.id} value={String(a.id)} disabled={order.includes(a.id)}>{a.name}</SelectItem>)}</SelectContent></Select></div>}
    </main>
  </div>;
}
