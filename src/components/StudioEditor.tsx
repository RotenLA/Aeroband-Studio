import { toast } from 'sonner';
import { useLanguage } from './LanguageProvider';
import { preferredName } from '@/lib/i18n/translate';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Plus, Trash2, RefreshCw } from 'lucide-react';
import { Button, buttonVariants } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { EFFECT_PAGES, TILE1_ALGO_PAGES, type EffectPage } from '@/config/effects';
import { findOnOffKnobIndex } from '@/config/categories';
import { cn } from '@/lib/utils';
import { PICKER_GROUPS, groupOptions, groupOfCategory } from '@/config/pickerGroups';
import { TIMBRES, GUITAR_TONE_SLOTS } from '@/config/timbres';
import { HARDWARE_TEXTURES, ScaledDevice, usePreloadHardware } from '@/components/hardware/DeviceFace';

interface Props {
  effectsPresets?: ReactNode;
  selected: number;
  onSelected: (slot: number) => void;
  onReadToneSlot?: (slot: number) => Promise<string | null>;
  /** Names read from guitar slots 1~20 at connect. */
  toneSlotNames?: Record<number,{zh:string;en:string}>;
  /** Guitar's running tone slot after sync/load; the STORE card follows it. */
  currentToneSlot?: number|null;
  /** Switches the guitar to a slot and syncs timbre + FX into the editor. */
  onLoadToneSlot?: (slot: number) => Promise<{zh:string|null;en:string|null}>;
  order: number[];
  activeModel: Record<number,string>;
  values: Record<string,number[]>;
  bypassed: Record<number,boolean>;
  onOrderChange: (order:number[]) => void;
  onModelChange: (category:number,page:string) => void;
  onChange: (page:string,index:number,value:number) => void;
  onBypass: (slot:number) => void;
  onClearAll: () => void;
  timbre: string | null;
  /** Name of the preset the guitar is running (0xEE), when it reported one. */
  presetName?: string;
  onTimbre: (code:string) => void;
  /** Present only while connected: writes timbre + chain + names to guitar slot 1~20. */
  onStore?: (slot:number,nameZh:string,nameEn:string) => Promise<void>;
}

export function MiniDevice({page,values,enabled}:{page:EffectPage;values:number[];enabled:boolean}) {
  return <div className="mini-device" aria-hidden="true"><ScaledDevice page={page} values={values} enabled={enabled} box={{w:150,h:92}}/></div>;
}

export function StudioEditor({effectsPresets,order,activeModel,values,bypassed,onOrderChange,onModelChange,onChange,onBypass,onClearAll,timbre,onTimbre,onStore,presetName,selected,onSelected:setSelected,onReadToneSlot,toneSlotNames,onLoadToneSlot,currentToneSlot}:Props) {
  const { language, t } = useLanguage();
  usePreloadHardware();

  const [dragFrom,setDragFrom]=useState<number|null>(null);
  const [dropAt,setDropAt]=useState<number|null>(null);
  // While a slot is dragged, every spot counts as a move target so the browser never shows its no-drop cursor.
  useEffect(()=>{
    if(dragFrom===null) return;
    const allow=(e:DragEvent)=>{e.preventDefault();if(e.dataTransfer) e.dataTransfer.dropEffect='move';};
    const end=(e:DragEvent)=>{if(!(e.target as HTMLElement)?.closest?.('.chain-cell')) e.preventDefault();};
    document.addEventListener('dragover',allow);document.addEventListener('drop',end);
    return ()=>{document.removeEventListener('dragover',allow);document.removeEventListener('drop',end);};
  },[dragFrom]);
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
  };
  const group=category?groupOfCategory(category):undefined;
  const usedElsewhere=(cat:number)=>order.some((c,i)=>c===cat && i!==selected);
  const changeGroup=(value:string)=>{
    if(value==='none'){changeCategory('0');return;}
    const g=PICKER_GROUPS.find(x=>x.id===value);
    const opt=g && groupOptions(g).find(o=>!usedElsewhere(o.category));
    if(opt) changeCategory(String(opt.category));
  };
  const chooseOption=(pageId:string)=>{
    const opt=group && groupOptions(group).find(o=>o.pageId===pageId);
    if(!opt) return;
    if(opt.category!==category) changeCategory(String(opt.category)); else chooseModel(pageId);
  };
  const storeBtn=useRef<HTMLButtonElement>(null);
  const [storeAt,setStoreAt]=useState<{top:number;right:number}|null>(null);
  const [storeSlot,setStoreSlot]=useState('1');
  const [nameZh,setNameZh]=useState('');
  const [nameEn,setNameEn]=useState('');
  const [storing,setStoring]=useState(false);
  const [slotIds,setSlotIds]=useState<Record<number,string>>({});
  const [slotReading,setSlotReading]=useState(false);
  const [slotNames,setSlotNames]=useState<Record<number,{zh:string;en:string}>>({});
  useEffect(()=>{ if(toneSlotNames) setSlotNames(s=>({...s,...toneSlotNames})); },[toneSlotNames]);
  useEffect(()=>{ if(currentToneSlot) setStoreSlot(String(currentToneSlot)); },[currentToneSlot]);
  // Name fields always mirror the chosen slot; an unused slot shows empty fields, never the previous tone's name.
  const chosenName=slotNames[Number(storeSlot)];
  useEffect(()=>{ setNameZh(chosenName?.zh ?? ''); setNameEn(chosenName?.en ?? ''); },[storeSlot,chosenName?.zh,chosenName?.en]);
  const [loading,setLoading]=useState(false);
  const loadSlot=async()=>{
    if(!onLoadToneSlot||loading) return;
    setLoading(true);
    try { const r=await onLoadToneSlot(Number(storeSlot)); if(r.zh) setNameZh(r.zh); if(r.en) setNameEn(r.en); toast.success(`已载入槽位 ${storeSlot}${r.zh?`：${r.zh}`:''}`); }
    catch(e){ toast.error(`读取失败：${e instanceof Error?e.message:String(e)}`); }
    finally { setLoading(false); }
  };
  const storeConnected=!!onStore;
  useEffect(()=>{ if(!storeConnected) {setSlotIds({});setSlotNames({});setNameZh('');setNameEn('');setStoreAt(null);} },[storeConnected]);
  const readSlot=async()=>{
    if(!onReadToneSlot || slotReading) return;
    setSlotReading(true);
    try {const id=await onReadToneSlot(Number(storeSlot)); if(id===null) toast.info('该槽位未返回配置ID，不能确认名称或内容'); else setSlotIds(s=>({...s,[Number(storeSlot)]:id}));}
    catch(e){toast.error(String(e));} finally {setSlotReading(false);}
  };
  const storeBlock=!onStore?'请先连接设备':!timbre?'请先选择音色':!nameZh.trim()||!nameEn.trim()?'请填写中英文名':new TextEncoder().encode(nameZh.trim()).length>32?'中文名过长（最多约10个汉字）':nameEn.trim().length>32||/[^\x20-\x7e]/.test(nameEn.trim())?'英文名只能是32个以内英文字符':null;
  const doStore=async()=>{
    if(!onStore||storeBlock) return;
    setStoring(true);
    try { await onStore(Number(storeSlot),nameZh.trim(),nameEn.trim()); setSlotNames(s=>({...s,[Number(storeSlot)]:{zh:nameZh.trim(),en:nameEn.trim()}})); toast.success(`已写入槽位 ${storeSlot}`); setStoreAt(null); }
    catch(e){ toast.error(`写入失败：${e instanceof Error?e.message:String(e)}`); }
    finally { setStoring(false); }
  };
  const timbreBtn=useRef<HTMLButtonElement>(null);
  const [timbreAt,setTimbreAt]=useState<{top:number;left:number}|null>(null);
  useEffect(() => {
    if (!timbreAt && !storeAt) return;
    const outside = (e: PointerEvent) => {
      const target = e.target instanceof Element ? e.target : null;
      if (target?.closest('.timbre-card, .store-card, .store-btn, [data-setting-menu]')) return;
      setTimbreAt(null); setStoreAt(null);
    };
    document.addEventListener('pointerdown', outside, true);
    return () => document.removeEventListener('pointerdown', outside, true);
  }, [timbreAt, storeAt]);
  const openTimbre=()=>{
    const r=timbreBtn.current?.getBoundingClientRect();
    if(!r) return;
    setStoreAt(null);
    setTimbreAt(at=>at?null:{top:r.bottom+8,left:Math.max(8,r.left)});
  };
  const openStore=()=>{
    setTimbreAt(null);
    const r=storeBtn.current?.getBoundingClientRect();
    if(!r) return;
    setStoreAt(at=>at?null:{top:r.bottom+8,right:Math.max(8,window.innerWidth-r.right)});
  };
  return <div className="studio-editor">
    <div className="hw-warm" aria-hidden="true" style={{backgroundImage:HARDWARE_TEXTURES.map(u=>`url(${u})`).join(',')}}/>
    <section className="signal-chain" aria-label="五槽位效果链">
      <div className="chain-end chain-in">
        <button ref={timbreBtn} type="button" className="store-btn timbre-btn" aria-label="音色" aria-expanded={!!timbreAt} onClick={openTimbre}>{TIMBRES.find(t=>t.code===timbre)?.name ?? timbre ?? '选择音色'}</button>
        <span className="chain-end-label">TIMBRE</span>
      </div>
      {timbreAt && <div className="float-card timbre-card" role="dialog" aria-label="选择音色" style={{top:timbreAt.top,left:timbreAt.left}} onKeyDown={e=>{if(e.key==='Escape')setTimbreAt(null);}}>
        <div className="float-card-head"><span>选择音色</span><button className="float-close" aria-label="关闭音色" onClick={()=>setTimbreAt(null)}>×</button></div>
        <div className="timbre-list">{TIMBRES.map(t=><button key={t.code} type="button" className={cn('pick-tile',t.code===timbre && 'on')} aria-pressed={t.code===timbre} onClick={()=>{onTimbre(t.code);setTimbreAt(null);}}>{t.name}</button>)}</div>
      </div>}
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
              <span className="slot-caption">Slot {slot}</span>
            </div>
            <button type="button" role="switch" aria-checked={slotOn} aria-label={`Slot ${slot} 开关`} className={cn('slot-switch',slotOn && 'on')} onClick={()=>onBypass(slot)}><i className={cn('status-led',slotOn && 'lit')}/>{slotOn?'ON':'BYPASS'}</button>
          </div>;
        })}
      </div><div className="chain-end chain-out">
        <button ref={storeBtn} type="button" className="store-btn" aria-expanded={!!storeAt} onClick={openStore}>STORE</button>
        <span className="chain-end-label">写入琴</span>
      </div>
      {storeAt && <div className="float-card store-card" role="dialog" aria-label="写入琴" style={{top:storeAt.top,right:storeAt.right}} onKeyDown={e=>{if(e.key==='Escape')setStoreAt(null);}}>
        <div className="float-card-head"><span>写入琴<small> · 当前音色 + 效果链{presetName && <> · 吉他当前：<span data-language-value="">{presetName}</span></>}</small></span><button className="float-close" aria-label="关闭写入" onClick={()=>setStoreAt(null)}>×</button></div>
        <div className="store-field store-slots"><span>音色槽</span><div className="slot-grid" role="radiogroup" aria-label="音色槽">{Array.from({length:GUITAR_TONE_SLOTS},(_,i)=>{const v=String(i+1);return <button key={v} type="button" role="radio" aria-checked={storeSlot===v} className={cn('pick-tile',storeSlot===v ? 'on' : slotNames[i+1] ? 'has-name' : 'is-empty')} data-language-value="" title={preferredName(slotNames[i+1], language) || t(slotIds[i+1] ? `配置ID ${slotIds[i+1]}`:'名称未读取')} onClick={()=>setStoreSlot(v)}>{v}</button>;})}</div></div>
        <div className="store-field"><span>槽 {storeSlot}</span><span data-language-value="">{preferredName(slotNames[Number(storeSlot)], language) || t(slotIds[Number(storeSlot)] ? `配置ID ${slotIds[Number(storeSlot)]}` : '名称未读取')}</span><Button variant="ghost" size="icon" aria-label="获取所选音色槽配置ID" title="获取所选音色槽配置ID" disabled={!onReadToneSlot||slotReading} onClick={()=>{void readSlot();}}><RefreshCw className={slotReading?'animate-spin':''}/></Button></div>
        <label className="store-field"><span>中文名</span><input className="store-input" value={nameZh} onChange={e=>setNameZh(e.target.value)} placeholder="例如 清音电吉他混响"/></label>
        <label className="store-field"><span>英文名</span><input className="store-input" value={nameEn} onChange={e=>setNameEn(e.target.value)} placeholder="e.g. Clean Hall"/></label>
        <div className="store-actions"><Button size="sm" variant="outline" disabled={!onLoadToneSlot||loading||storing} onClick={()=>{void loadSlot();}}>{loading?'读取中…':`读取槽位 ${storeSlot}`}</Button>
        <Button size="sm" disabled={!!storeBlock||storing||loading} onClick={()=>{void doStore();}}>{storing?'写入中…':`写入槽位 ${storeSlot}`}</Button></div>
        {storeBlock && <small className="store-note">{storeBlock}</small>}
      </div>}
    </section>
    <div className="editor-toolbar">
      {effectsPresets}
      <div className="toolbar-actions">
        <div className="model-picker">
          <Select value={group?.id ?? 'none'} onValueChange={changeGroup}><SelectTrigger aria-label="效果类型"><SelectValue/></SelectTrigger><SelectContent className="group-menu"><SelectItem className="opt-item" value="none">空</SelectItem>{PICKER_GROUPS.map(g=>{const opts=groupOptions(g);return <SelectItem key={g.id} className="opt-item" value={g.id} disabled={g.id!==group?.id && opts.every(o=>usedElsewhere(o.category))}><span className="opt-row"><span>{g.name}</span><span className="opt-num">{opts.length}</span></span></SelectItem>;})}</SelectContent></Select>
          {group && page && <Select value={page.id} onValueChange={chooseOption}><SelectTrigger aria-label="更换模型"><SelectValue/></SelectTrigger><SelectContent>{groupOptions(group).map(o=><SelectItem key={o.pageId} value={o.pageId} disabled={usedElsewhere(o.category)}>{o.label}</SelectItem>)}</SelectContent></Select>}
        </div>
        <Button variant="outline" size="sm" className="clear-all" onClick={()=>{onClearAll();setSelected(0);}} disabled={!order.some(Boolean)}><Trash2/>Clear All Slots</Button>
      </div>
    </div>
    <main className="modulation-stage">
      {page && <ScaledDevice key={page.id} page={page} values={params} enabled={enabled} interactive box="fit" onChange={(i,v)=>onChange(page.id,i,v)} {...(ownIndex>=0 ? {onToggle:toggleOwn,switchOn:(params[ownIndex] ?? 0)<128} : {})}/>}
    </main>
  </div>;
}
