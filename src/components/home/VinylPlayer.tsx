import { useEffect, useReducer, useRef, useState, useSyncExternalStore, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import { ChevronUp, ChevronDown, Check } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useLanguage } from '@/components/LanguageProvider';
import { cn } from '@/lib/utils';
import { discAt, drumEngine } from '@/lib/drumEngine';
import { discPosition, discCount, initialVinylState, vinylReducer, VINYL_STYLES } from '@/lib/vinyl';
import { visibleDiscs, type TrackTs } from '@/lib/chordTrack';
import type { DiscDocument } from '@/lib/discLibrary';

function PlaybackIcon({ playing }: { playing: boolean }) {
  return <svg viewBox="0 0 24 24" aria-hidden="true" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round">{playing ? <><rect x="6" y="5" width="4" height="14" rx="1"/><rect x="14" y="5" width="4" height="14" rx="1"/></> : <path d="M8 5 20 12 8 19Z"/>}</svg>;
}

function Cover({ genre }: { genre: number }) {
  const art = [3, 1, 3, 0, 4, 0, 2, 2, 0, 1][genre] ?? 0;
  return <svg viewBox="0 0 100 100" className={`vp-cover vp-genre-${genre}`} aria-hidden="true">
    <circle cx="50" cy="50" r="50" className="vp-cover-base" />
    {art === 0 && <><path d="M0 70h100v30H0zM12 70V45h12v25m8 0V30h10v40m8 0V50h13v20m8 0V22h12v48" className="vp-art-dark"/><circle cx="72" cy="28" r="10" className="vp-art-light"/><path d="M24 58q-8 20 5 20t10-22V27l12 6-6 10-8-4" className="vp-art-line"/></>}
    {art === 1 && <><path d="M57 7 25 55h24l-9 38 39-53H55z" className="vp-art-light"/><path d="m0 20 100 60M0 35l100 60M0 5l100 60" className="vp-art-line"/></>}
    {art === 2 && <><circle cx="35" cy="45" r="27" className="vp-art-dark"/><circle cx="68" cy="63" r="25" className="vp-art-light"/><path d="M0 72q25-40 50 0t50 0M0 83q25-40 50 0t50 0" className="vp-art-line"/></>}
    {art === 3 && <><circle cx="69" cy="29" r="17" className="vp-art-light"/><path d="m0 80 27-42 27 28 15-14 31 34v14H0z" className="vp-art-dark"/><path d="m0 84 25-15 29 15 22-10 24 12" className="vp-art-line"/></>}
    {art === 4 && <><path d="M0 75q25-18 50 0t50 0v25H0z" className="vp-art-dark"/><path d="M53 22v35q17-5 17 10t-17 15q-19 0-17-14t12-11V22z" className="vp-art-light"/><path d="M17 15v60m8-60v60m57-60v60" className="vp-art-line"/></>}
    {genre >= 5 && <path d={genre === 9 ? 'M5 40h15v20h15V30h15v40h15V20h15v35h15' : genre === 8 ? 'M5 65q22-40 45 0t45 0M5 75q22-40 45 0t45 0' : 'M10 25 90 75M10 75 90 25M50 5v90'} className="vp-art-line"/>}
    <text x="50" y="15" textAnchor="middle" className="vp-label-brand">AEROBAND</text><text x="50" y="92" textAnchor="middle" className="vp-label-number">STUDIO</text>
  </svg>;
}
export type VinylControl = {
  catalog: readonly DiscDocument[]; selected: DiscDocument | null; kind: 'drum' | 'style'; connected: boolean; busy: boolean;
  hardwareOn: boolean; previewId: number | null; onSelect: (disc: DiscDocument) => void; onToggle: () => void; onPreview: (disc: DiscDocument) => void;
};
function Record({ info, spinning }: { info: DiscDocument; spinning: boolean }) {
  const { language } = useLanguage(), ts = info.draft.meter;
  const name = language === 'en' ? info.nameEn : info.nameZh;
  return <div className={cn('vp-record', spinning && 'spinning')}><div className="vp-record-spin"><Cover genre={info.draft.style}/><div className="vp-record-grooves"/><div className="vp-centre-label"/><svg viewBox="0 0 100 100" className="vp-record-number" aria-hidden="true"><text x="50" y="36" textAnchor="middle" dominantBaseline="central" className="vp-record-ts">{ts[0]}/{ts[1]}</text><text x="50" y="64" textAnchor="middle" dominantBaseline="central" className="vp-record-ts">{info.draft.bpm} BPM</text><text x="50" y="50" textAnchor="middle" dominantBaseline="central">{String(info.number).padStart(2,'0')}</text><text x="50" y="76" textAnchor="middle" className="vp-record-ts">{name}</text></svg></div><div className="vp-record-sheen"/><div className="vp-record-hole"/></div>;
}
export function VinylPlayer({ control: c, style, closeSignal, onOpen, onCreate, canCreate = true, creating = false, bass = false, ts = [4, 4] }: { control: VinylControl; style: CSSProperties; closeSignal?: number; onOpen: () => void; onCreate: () => void; canCreate?: boolean; creating?: boolean; bass?: boolean; ts?: TrackTs }) {
  const { t } = useLanguage();
  const [s, dispatch] = useReducer(vinylReducer, initialVinylState);
  const [menu, setMenu] = useState<{left:number;top:number} | null>(null);
  const [changing, setChanging] = useState(false);
  const [departing, setDeparting] = useState<DiscDocument | null>(null);
  const root = useRef<HTMLDivElement>(null), menuRef = useRef<HTMLDivElement>(null);
  const wheelTime = useRef(0);
  useEffect(() => { dispatch({type:'close'}); setMenu(null); },[closeSignal]);
  useEffect(() => { const outside = (e: PointerEvent) => { if(e.target instanceof Node && !root.current?.contains(e.target) && !menuRef.current?.contains(e.target)) { setMenu(null); dispatch({type:'close'}); } }; document.addEventListener('pointerdown',outside); const escape = (e:KeyboardEvent) => { if(e.key === 'Escape') {setMenu(null);dispatch({type:'close'});} }; document.addEventListener('keydown',escape); return () => {document.removeEventListener('pointerdown',outside);document.removeEventListener('keydown',escape);}; },[]);
  const selected = c.selected, old = useRef(selected);
  useEffect(() => {
    if (old.current?.cfgId === selected?.cfgId) return;
    setDeparting(old.current); old.current = selected; setChanging(true);
    if (selected && selected.draft.style !== s.style) dispatch({type:'style',style:selected.draft.style});
    const id = setTimeout(() => {setChanging(false);setDeparting(null);},400); return () => clearTimeout(id);
  },[selected?.cfgId]);
  const eligible = (d: DiscDocument) => d.kind === c.kind && (!bass || (d.draft.meter[0] === ts[0] && d.draft.meter[1] === ts[1]));
  const shelf = c.catalog.filter(d => d.draft.style === s.style && eligible(d));
  const count = shelf.length, offset = Math.max(0, Math.min(s.offset, count - 5));
  const scroll = (direction:number) => dispatch({type:'scroll',direction,count});
  const switchStyle = (genre:number) => {setMenu(null);dispatch({type:'style',style:genre});};
  const previewOn = (d: DiscDocument) => c.previewId === d.cfgId;
  return <div ref={root} data-language-value="" className={cn('vinyl-player', s.expanded && 'expanded', changing && 'changing')} style={style} data-testid="vinyl-player" data-changing={changing} data-style={s.style} data-selected={selected ? selected.cfgId : 'none'} data-playing={c.hardwareOn ? 'hardware' : c.previewId ?? 'none'}>
    <div className="vp-machine"><div className="vp-frame"><div className="vp-inner-edge"/>
      <div key={selected?.cfgId ?? 'empty'} className="vp-loaded">{selected && <Record info={selected} spinning={c.hardwareOn || previewOn(selected)}/>}
      <Button variant="ghost" className="vp-main-play" disabled={c.busy || changing || !selected || !c.connected} tabIndex={s.expanded || changing ? -1 : 0} title={t(c.hardwareOn ? '停止' : '播放选中碟片')} aria-label={t(c.hardwareOn ? '停止' : '播放选中碟片')} aria-pressed={c.hardwareOn} onClick={c.onToggle}><PlaybackIcon playing={c.hardwareOn}/></Button></div>
      {departing && <div className="vp-loaded vp-departing" aria-hidden="true"><Record info={departing} spinning={false}/></div>}
      <div className="vp-glass"/><i className="vp-screw tl"/><i className="vp-screw tr"/><i className="vp-screw bl"/><i className="vp-screw br"/>
    </div><div className="vp-side"><Button variant="ghost" className="vp-side-key" aria-label={t('碟片')} aria-expanded={s.expanded} onClick={()=>{ setMenu(null); if(!s.expanded) onOpen(); dispatch({type:'expand'}); }}>{t('碟片')}</Button><Button variant="ghost" className="vp-side-key" aria-label={t('风格')} aria-expanded={!!menu} onClick={e=>{ if(menu) {setMenu(null);return;} if(!s.expanded) onOpen(); const r=e.currentTarget.getBoundingClientRect(); setMenu({left:Math.max(12,Math.min(r.right+12,window.innerWidth-224)),top:Math.max(72,Math.min(r.top,window.innerHeight-520))}); }}>{t('风格')}</Button><Button variant="ghost" className="vp-side-key" data-expand-from aria-label={t('创作')} aria-expanded={creating} disabled={!canCreate || c.busy} title={canCreate ? undefined : t('请先连接串口')} onClick={()=>{setMenu(null);dispatch({type:'close'});onCreate();}}>{t('创作')}</Button></div></div>
    <div className="vp-orbit" onWheel={e=>{if(!s.expanded || changing)return;e.preventDefault();if(Date.now()-wheelTime.current<180)return;wheelTime.current=Date.now();scroll(e.deltaY);}}>
      {shelf.map((d,i)=>{const pos=discPosition(i,offset);return <div key={d.cfgId} className={cn('vp-orbit-disc',pos.visible && 'visible')} style={{'--dx':pos.x,'--dy':pos.y} as CSSProperties} aria-hidden={!s.expanded || changing || !pos.visible}>
        <Button variant="ghost" className="vp-select-disc" aria-label={`${t('选中碟片')} ${d.number}`} disabled={!c.connected || c.busy} tabIndex={s.expanded && !changing && pos.visible ? 0 : -1} onClick={()=>{dispatch({type:'close'});c.onSelect(d);}}><Record info={d} spinning={previewOn(d)}/></Button>
        <Button variant="ghost" className="vp-preview-play" title={`${t('试听碟片')} ${d.number}`} aria-label={`${t(previewOn(d) ? '停止试听' : '试听碟片')} ${d.number}`} aria-pressed={previewOn(d)} disabled={c.busy || c.hardwareOn} tabIndex={s.expanded && !changing && pos.visible && !c.hardwareOn ? 0 : -1} onClick={()=>c.onPreview(d)}><PlaybackIcon playing={previewOn(d)}/></Button>
      </div>;})}
      <div className="vp-port top"/><div className="vp-port bottom"/>
      <div className="vp-scroll"><Button variant="ghost" size="icon" aria-label={t('上一张碟片')} disabled={offset===0} onClick={()=>scroll(-1)}><ChevronUp/></Button><span>{count ? `${offset+1}–${Math.min(offset+5,count)} / ${count}` : t(c.kind === 'style' ? '暂无风格包碟片' : '该拍号暂无碟片')}</span><Button variant="ghost" size="icon" aria-label={t('下一张碟片')} disabled={offset>=count-5} onClick={()=>scroll(1)}><ChevronDown/></Button></div>
    </div>
    {menu && createPortal(<div ref={menuRef} data-language-value="" className="float-card vp-style-menu" role="dialog" aria-label={t('选择风格')} style={{...menu,maxHeight:window.innerHeight-menu.top-12}}><div className="float-card-head">{t('选择风格')}<Button variant="ghost" className="float-close" aria-label={t('关闭风格选择')} onClick={()=>setMenu(null)}>×</Button></div>{VINYL_STYLES.map((name,i)=><Button key={name} variant="ghost" className="vp-style-option" aria-pressed={s.style===i} onClick={()=>switchStyle(i)}><span className="vp-style-cover"><Cover genre={i}/></span><span>{t(name)}</span><small>{c.catalog.filter(d=>d.draft.style===i && eligible(d)).length}</small>{s.style===i && <Check/>}</Button>)}</div>,document.body)}
  </div>;
}
