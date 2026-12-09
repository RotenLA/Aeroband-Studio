import { useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { Button, buttonVariants } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { EFFECT_PAGES, TILE1_ALGOS, TILE1_ALGO_PAGES, type EffectPage } from '@/config/effects';
import { findOnOffKnobIndex, algoDisplayName } from '@/config/categories';
import { cn } from '@/lib/utils';
import { HARDWARE_TEXTURES, ScaledDevice, usePreloadHardware } from '@/components/hardware/DeviceFace';

interface Props {
  order: number[];
  activeModel: Record<number,string>;
  values: Record<string,number[]>;
  bypassed: Record<number,boolean>;
  onOrderChange: (order:number[]) => void;
  onModelChange: (category:number,page:string) => void;
  onChange: (page:string,index:number,value:number) => void;
  onBypass: (slot:number) => void;
  onClearAll: () => void;
}

export function MiniDevice({page,values,enabled}:{page:EffectPage;values:number[];enabled:boolean}) {
  return <div className="mini-device" aria-hidden="true"><ScaledDevice page={page} values={values} enabled={enabled} box={{w:150,h:92}}/></div>;
}

export function StudioEditor({order,activeModel,values,bypassed,onOrderChange,onModelChange,onChange,onBypass,onClearAll}:Props) {
  usePreloadHardware();
  const [selected,setSelected]=useState(0);
  const [dragFrom,setDragFrom]=useState<number|null>(null);
  const [dropAt,setDropAt]=useState<number|null>(null);
  const category=order[selected] ?? 0;
  const modelIds=TILE1_ALGO_PAGES[category] ?? [];
  const page=EFFECT_PAGES.find(p=>p.id===(activeModel[category] ?? modelIds[0]));
  const params=page ? values[page.id] ?? page.knobs.map(k=>k.initial) : [];
  const pageOf=(slot:number)=>{const cat=order[slot] ?? 0;const id=activeModel[cat] ?? TILE1_ALGO_PAGES[cat]?.[0];return cat?EFFECT_PAGES.find(p=>p.id===id):undefined;};
  /** Sound passes only when the slot is on and, for devices with their own switch, that switch is on too. */
  const isLive=(slot:number,p:EffectPage|undefined)=>{
    if(!p || bypassed[slot]) return false;
    const idx=findOnOffKnobIndex(p);
    return idx<0 || ((values[p.id] ?? p.knobs.map(k=>k.initial))[idx] ?? 0)<128;
  };
  const enabled=isLive(selected,page);
  const ownIndex=page ? findOnOffKnobIndex(page) : -1;
  const toggleOwn=()=>{if(page && ownIndex>=0) onChange(page.id,ownIndex,(params[ownIndex] ?? 0)<128?255:0);};
  const changeCategory=(value:string)=>{
    const next=Array.from({length:Math.max(order.length,selected+1)},(_,i)=>order[i] ?? 0);
    next[selected]=Number(value);
    while(next.length && next[next.length-1]===0) next.pop();
    onOrderChange(next);
  };
  const swap=(from:number,to:number)=>{
    if(from===to) return;
    const next=Array.from({length:Math.max(order.length,from+1,to+1)},(_,i)=>order[i] ?? 0);
    [next[from],next[to]]=[next[to] ?? 0,next[from] ?? 0];
    while(next.length && next[next.length-1]===0) next.pop();
    onOrderChange(next);setSelected(to);
  };
  const chooseModel=(id:string)=>{
    const nextPage=EFFECT_PAGES.find(p=>p.id===id);
    if(!nextPage)return;
    onModelChange(category,id);
    const index=findOnOffKnobIndex(nextPage);
    if(index>=0) onChange(id,index,0);
  };
  return <div className="studio-editor">
    <div className="hw-warm" aria-hidden="true" style={{backgroundImage:HARDWARE_TEXTURES.map(u=>`url(${u})`).join(',')}}/>
    <section className="signal-chain" aria-label="五槽位效果链">
      <span className="signal-end">INPUT</span>
      <div className="slot-track">
        {Array.from({length:5},(_,slot)=>{
          const p=pageOf(slot);
          const live=isLive(slot,p);
          const slotOn=!bypassed[slot];
          return <div key={slot} className={cn('chain-cell',dropAt===slot && dragFrom!==slot && 'is-drop-target')}
            onDragOver={e=>{if(dragFrom!==null){e.preventDefault();setDropAt(slot);}}}
            onDragLeave={()=>setDropAt(d=>d===slot?null:d)}
            onDrop={e=>{e.preventDefault();if(dragFrom!==null) swap(dragFrom,slot);setDragFrom(null);setDropAt(null);}}>
            <div role="button" tabIndex={0} className={cn(buttonVariants({variant:'ghost'}),'chain-slot',slot===selected && 'is-selected',p && !live && 'is-bypassed')} aria-label={`Slot ${slot}${p ? ` ${p.title}`:' 空'}`} aria-pressed={slot===selected} onClick={()=>setSelected(slot)} onKeyDown={e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();setSelected(slot);}}}
              draggable={!!p} onDragStart={e=>{e.dataTransfer.effectAllowed='move';e.dataTransfer.setData('text/plain',String(slot));setDragFrom(slot);}} onDragEnd={()=>{setDragFrom(null);setDropAt(null);}}>
              {p?<MiniDevice page={p} values={values[p.id] ?? p.knobs.map(k=>k.initial)} enabled={live}/>:<div className="empty-slot"><Plus/><small>EMPTY</small></div>}
              <span className="slot-caption"><i className={cn('status-led',live && 'lit')}/>Slot {slot}</span>
            </div>
            <button type="button" role="switch" aria-checked={slotOn} aria-label={`Slot ${slot} 开关`} className={cn('slot-switch',slotOn && 'on')} onClick={()=>onBypass(slot)}><i className={cn('status-led',slotOn && 'lit')}/>{slotOn?'ON':'BYPASS'}</button>
          </div>;
        })}
      </div><span className="signal-end">OUTPUT</span>
    </section>
    <div className="editor-toolbar">
      <span className="toolbar-model">{page?.title ?? 'EMPTY'}<span> / {category?algoDisplayName(category):'空'} · SLOT {selected}</span></span>
      <div className="toolbar-actions">
        <div className="model-picker">
          <Select value={String(category)} onValueChange={changeCategory}><SelectTrigger aria-label="效果类型"><SelectValue placeholder="添加效果"/></SelectTrigger><SelectContent><SelectItem value="0">空</SelectItem>{TILE1_ALGOS.map(a=><SelectItem key={a.id} value={String(a.id)} disabled={order.includes(a.id) && a.id!==category}>{a.name}</SelectItem>)}</SelectContent></Select>
          {modelIds.length>1 && page && <Select value={page.id} onValueChange={chooseModel}><SelectTrigger aria-label="更换模型"><SelectValue/></SelectTrigger><SelectContent>{modelIds.map(id=>{const p=EFFECT_PAGES.find(p=>p.id===id);return p?<SelectItem key={id} value={id}>{p.title}</SelectItem>:null;})}</SelectContent></Select>}
        </div>
        <Button variant="outline" size="sm" className="clear-all" onClick={()=>{onClearAll();setSelected(0);}} disabled={!order.some(Boolean)}><Trash2/>Clear All Slots</Button>
      </div>
    </div>
    <main className="modulation-stage">
      {page && <ScaledDevice key={page.id} page={page} values={params} enabled={enabled} interactive box="fit" onChange={(i,v)=>onChange(page.id,i,v)} {...(ownIndex>=0 ? {onToggle:toggleOwn} : {})}/>}
    </main>
  </div>;
}
