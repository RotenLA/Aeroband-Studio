import { useState } from 'react';
import { ArrowLeft, ArrowRight, Plus, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { EFFECT_PAGES, TILE1_ALGOS, TILE1_ALGO_PAGES, type EffectPage } from '@/config/effects';
import { findOnOffKnobIndex, algoDisplayName } from '@/config/categories';
import { cn } from '@/lib/utils';
import { ScaledDevice, usePreloadHardware } from '@/components/hardware/DeviceFace';

interface Props {
  order: number[];
  activeModel: Record<number,string>;
  values: Record<string,number[]>;
  onOrderChange: (order:number[]) => void;
  onModelChange: (category:number,page:string) => void;
  onChange: (page:string,index:number,value:number) => void;
}

export function MiniDevice({page,values,enabled}:{page:EffectPage;values:number[];enabled:boolean}) {
  return <div className="mini-device" aria-hidden="true"><ScaledDevice page={page} values={values} enabled={enabled} box={{w:150,h:92}}/></div>;
}

export function StudioEditor({order,activeModel,values,onOrderChange,onModelChange,onChange}:Props) {
  usePreloadHardware();
  const [selected,setSelected]=useState(0);
  const [overview,setOverview]=useState(false);
  const category=order[selected] ?? 0;
  const modelIds=TILE1_ALGO_PAGES[category] ?? [];
  const page=EFFECT_PAGES.find(p=>p.id===(activeModel[category] ?? modelIds[0]));
  const params=page ? values[page.id] ?? page.knobs.map(k=>k.initial) : [];
  const onIndex=page ? findOnOffKnobIndex(page) : -1;
  const enabled=page ? onIndex<0 || params[onIndex]===0 : false;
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
  return <div className="studio-editor">
    <section className="signal-chain" aria-label="五槽位效果链">
      <span className="signal-end">INPUT<i className="jack-plug"/></span>
      <div className="slot-track">
        {Array.from({length:5},(_,slot)=>{
          const cat=order[slot] ?? 0;
          const id=activeModel[cat] ?? TILE1_ALGO_PAGES[cat]?.[0];
          const p=EFFECT_PAGES.find(p=>p.id===id);
          const off=p?findOnOffKnobIndex(p):-1;
          const isOn=p && (off<0 || (values[p.id]?.[off] ?? p.knobs[off]?.initial)===0);
          return <Button key={slot} variant="ghost" className={cn('chain-slot',slot===selected && !overview && 'is-selected',p && !isOn && 'is-bypassed')} aria-label={`Slot ${slot}${p ? ` ${p.title}`:' 空槽位'}`} aria-pressed={slot===selected && !overview} onClick={()=>{setSelected(slot);setOverview(false);}}>
            {p?<MiniDevice page={p} values={values[p.id] ?? p.knobs.map(k=>k.initial)} enabled={!!isOn}/>:<div className="empty-slot"><Plus/><small>EMPTY</small></div>}
            <span className="slot-caption"><i className={cn('status-led',isOn && 'lit')}/>Slot {slot}</span>
          </Button>;
        })}
      </div><span className="signal-end"><i className="jack-plug out"/>OUTPUT</span>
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
      {overview ? <div className="overview-devices">{Array.from({length:5},(_,slot)=>{const cat=order[slot] ?? 0;const id=activeModel[cat] ?? TILE1_ALGO_PAGES[cat]?.[0];const p=EFFECT_PAGES.find(p=>p.id===id);return <Button key={slot} variant="ghost" className="overview-item" onClick={()=>{setSelected(slot);setOverview(false);}}>{p?<MiniDevice page={p} values={values[p.id] ?? p.knobs.map(k=>k.initial)} enabled/>:<Plus/>}<span>Slot {slot}</span><strong>{p?.title ?? 'EMPTY'}</strong></Button>;})}</div> : page ? <>
        <ScaledDevice key={page.id} page={page} values={params} enabled={enabled} interactive box="fit" onChange={(i,v)=>onChange(page.id,i,v)} onToggle={toggle}/>
      </> : <div className="empty-stage"><Plus/><h2>Slot {selected}</h2><Select value="0" onValueChange={changeCategory}><SelectTrigger aria-label="插入效果"><SelectValue placeholder="插入效果"/></SelectTrigger><SelectContent><SelectItem value="0">选择效果</SelectItem>{TILE1_ALGOS.map(a=><SelectItem key={a.id} value={String(a.id)} disabled={order.includes(a.id)}>{a.name}</SelectItem>)}</SelectContent></Select></div>}
    </main>
  </div>;
}
