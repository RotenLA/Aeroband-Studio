import { useEffect, useReducer, useRef, useState, useSyncExternalStore, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import { ChevronUp, ChevronDown, Check, Star } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useLanguage } from '@/components/LanguageProvider';
import { cn } from '@/lib/utils';
import { discAt, drumEngine } from '@/lib/drumEngine';
import { discPosition, discCount, initialVinylState, vinylReducer, VINYL_STYLES } from '@/lib/vinyl';
import { visibleDiscs, type TrackTs } from '@/lib/chordTrack';
import { favoriteKey, parseFavorites, toggleFavorite, type FavoriteDisc } from '@/lib/vinylFavorites';
import { hasNativeHost, nativeCall } from '@/lib/nativeSerial';
import data from '@/data/drumDiscs.json';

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
function Record({ genre, disc, spinning }: { genre: number; disc: number; spinning: boolean }) {
  const info = discAt(genre, disc); const ts = info?.ts;
  return <div className={cn('vp-record', spinning && 'spinning')}><div className="vp-record-spin"><Cover genre={genre}/><div className="vp-record-grooves"/><div className="vp-centre-label"/><svg viewBox="0 0 100 100" className="vp-record-number" aria-hidden="true">{ts && <text x="50" y="36" textAnchor="middle" dominantBaseline="central" className="vp-record-ts">{ts[0]}/{ts[1]}</text>}{info && <text x="50" y="64" textAnchor="middle" dominantBaseline="central" className="vp-record-ts">{info.bpm} BPM</text>}<text x="50" y="50" textAnchor="middle" dominantBaseline="central">{String(disc + 1).padStart(2,'0')}</text></svg></div><div className="vp-record-sheen"/><div className="vp-record-hole"/></div>;
}
export function VinylPlayer({ style, closeSignal, onOpen, bass = false, ts = [4, 4] }: { style: CSSProperties; closeSignal?: number; onOpen: () => void; bass?: boolean; ts?: TrackTs }) {
  const { t } = useLanguage();
  const [s, dispatch] = useReducer(vinylReducer, initialVinylState);
  const [menu, setMenu] = useState<{left:number;top:number} | null>(null);
  const [favorites, setFavorites] = useState<FavoriteDisc[]>([]);
  const [favoriteView, setFavoriteView] = useState(false);
  const [favoriteOffset, setFavoriteOffset] = useState(0);
  const [favoriteError, setFavoriteError] = useState(false);
  const saveQueue = useRef(Promise.resolve());
  useEffect(() => { if(hasNativeHost()) void nativeCall('favoritesRead').then(v=>setFavorites(parseFavorites(v))).catch(()=>setFavoriteError(true)); },[]);
  const star = (style:number, disc:number) => {
    const next=toggleFavorite(favorites,{style,disc});setFavorites(next);
    if(hasNativeHost()) saveQueue.current=saveQueue.current.then(async()=>{await nativeCall('favoritesWrite',next);setFavoriteError(false);}).catch(()=>setFavoriteError(true));
  };
  const starred = (style:number, disc:number) => favorites.some(d=>d.style===style && d.disc===disc);
  const [changing, setChanging] = useState(false);
  const [departing, setDeparting] = useState<{ style: number; disc: number; expanded: boolean; offset: number; discs: number[] } | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const wheelTime = useRef(0);
  useEffect(() => () => { if(timer.current) clearTimeout(timer.current); },[]);
  useEffect(() => { dispatch({type:'close'}); setMenu(null); },[closeSignal]);
  useEffect(() => { const outside = (e: PointerEvent) => { if(e.target instanceof Node && !root.current?.contains(e.target) && !menuRef.current?.contains(e.target)) { setMenu(null); dispatch({type:'close'}); } }; document.addEventListener('pointerdown',outside); const escape = (e:KeyboardEvent) => { if(e.key === 'Escape') {setMenu(null);dispatch({type:'close'});} }; document.addEventListener('keydown',escape); return () => {document.removeEventListener('pointerdown',outside);document.removeEventListener('keydown',escape);}; },[]);
  const switchStyle = (genre:number) => {
    setMenu(null);
    if(genre === s.style) return;
    if(drumEngine.getSnapshot().playing?.preview) drumEngine.halt();
    setFavoriteView(false);
    dispatch({type:'style',style:genre});
  };
  const drum = useSyncExternalStore(drumEngine.subscribe, drumEngine.getSnapshot, drumEngine.getSnapshot);

  const p = drum.playing && drum.playing.style === s.style ? drum.playing : null;
  // Bass on: only discs in the chord-track metre. Filtered discs fade where they stand; the rest slide on.
  const list = visibleDiscs(data.styles[s.style]?.discs ?? [], bass, ts);
  const loaded = list.includes(s.selected) ? s.selected : list[0] ?? -1;
  const prior = useRef({ style: s.style, disc: loaded, expanded: s.expanded, offset: s.offset, discs: list, filter: `${bass}:${ts.join('/')}` });
  useEffect(() => {
    const old = prior.current, filter = `${bass}:${ts.join('/')}`;
    if ((old.style !== s.style || old.filter !== filter) && (old.style !== s.style || old.disc !== loaded)) {
      if (timer.current) clearTimeout(timer.current);
      setDeparting(old.disc < 0 ? null : old);
      setChanging(true);
      timer.current = setTimeout(() => { setChanging(false); setDeparting(null); timer.current = null; },400);
    }
    prior.current = { style: s.style, disc: loaded, expanded: s.expanded, offset: s.offset, discs: list, filter };
    drumEngine.select(s.style, loaded);
  }, [s.style, loaded, bass, ts[0], ts[1], s.expanded, s.offset]);

  const shelf = favoriteView ? favorites.filter(d=>visibleDiscs(data.styles[d.style]?.discs ?? [],bass,ts).includes(d.disc)) : Array.from({length:discCount(s.style)},(_,disc)=>({style:s.style,disc}));
  const count = favoriteView ? shelf.length : list.length;
  const lastPos = useRef(new Map<string, { x: number; y: number }>());
  const [refilter, setRefilter] = useState(false);
  const firstFilter = useRef(true);
  useEffect(() => { if (firstFilter.current) { firstFilter.current = false; return; } setRefilter(true); const id = setTimeout(() => setRefilter(false), 950); return () => clearTimeout(id); }, [bass, ts[0], ts[1]]);
  const offset = Math.max(0, Math.min(favoriteView ? favoriteOffset : s.offset, count - 5));
  useEffect(() => { if (list.length && !list.includes(s.selected)) dispatch({ type: 'pick', disc: list[0] ?? 0 }); }, [bass, ts[0], ts[1], s.style]); // eslint-disable-line react-hooks/exhaustive-deps
  const scroll = (direction:number) => favoriteView ? setFavoriteOffset(Math.max(0,Math.min(count-5,offset+Math.sign(direction)))) : dispatch({type:'scroll',direction,count});
  const spinning = drum.section !== 'break';
  const live = !!drum.playing && !drum.playing.preview;
  const mainOn = live;
  const previewOn = (genre:number,disc:number) => !!drum.playing && drum.playing.preview && drum.playing.style===genre && drum.playing.disc===disc;
  return <div ref={root} data-language-value="" className={cn('vinyl-player', s.expanded && 'expanded', changing && 'changing', refilter && 'refilter')} style={style} data-testid="vinyl-player" data-changing={changing} data-favorites={favoriteView} data-section={drum.section ?? 'stopped'} data-style={s.style} data-selected={loaded < 0 ? 'none' : loaded} data-playing={p ? p.disc : 'none'}>
    <div className="vp-machine"><div className="vp-frame"><div className="vp-inner-edge"/>
      <div key={`${s.style}:${loaded}`} className="vp-loaded">{loaded >= 0 && <Record genre={s.style} disc={loaded} spinning={spinning && !!p && p.disc === loaded}/>}
      <Button variant="ghost" className="vp-main-play" disabled={changing || loaded < 0} tabIndex={s.expanded || changing ? -1 : 0} title={t(mainOn ? '停止' : '播放选中碟片')} aria-label={t(mainOn ? '停止' : '播放选中碟片')} aria-pressed={mainOn} onClick={()=>drumEngine.toggleSelected()}><PlaybackIcon playing={mainOn}/></Button></div>
      {loaded >= 0 && <Button variant="ghost" className="vp-star vp-main-star" aria-label={t(starred(s.style,loaded)?'取消收藏':'收藏当前碟片')} aria-pressed={starred(s.style,loaded)} onClick={()=>star(s.style,loaded)}><Star/></Button>}
      {departing && !departing.expanded && <div className="vp-loaded vp-departing" aria-hidden="true"><Record genre={departing.style} disc={departing.disc} spinning={false}/></div>}
      <div className="vp-glass"/><i className="vp-screw tl"/><i className="vp-screw tr"/><i className="vp-screw bl"/><i className="vp-screw br"/>
    </div><div className="vp-side"><Button variant="ghost" className="vp-side-key" aria-label={t('碟片')} aria-expanded={s.expanded} onClick={()=>{ setMenu(null); setFavoriteView(false); if(!s.expanded) onOpen(); if(favoriteView && s.expanded)return; dispatch({type:'expand'}); }}>{t('碟片')}</Button><Button variant="ghost" className="vp-side-key" aria-label={t('风格')} aria-expanded={!!menu} onClick={e=>{ if(menu) {setMenu(null);return;} if(!s.expanded) onOpen(); const r=e.currentTarget.getBoundingClientRect(); setMenu({left:Math.max(12,Math.min(r.right+12,window.innerWidth-224)),top:Math.max(72,Math.min(r.top,window.innerHeight-520))}); }}>{t('风格')}</Button><Button variant="ghost" className="vp-side-key" aria-label={t('收藏')} aria-expanded={favoriteView && s.expanded} onClick={()=>{setMenu(null);if(!s.expanded)onOpen();setFavoriteView(true);setFavoriteOffset(0);if(!s.expanded || favoriteView)dispatch({type:'expand'});}}>{t('收藏')}</Button></div></div>
    <div className="vp-orbit" onWheel={e=>{if(!s.expanded || changing)return;e.preventDefault();if(Date.now()-wheelTime.current<180)return;wheelTime.current=Date.now();scroll(e.deltaY);}}>
      {shelf.map(({style:genre,disc},shelfIndex)=>{const key=favoriteKey({style:genre,disc});const idx=favoriteView?shelfIndex:list.indexOf(disc);const filtered=idx<0;const pos=filtered?{...(lastPos.current.get(key)??discPosition(-1,0)),visible:false}:discPosition(idx,offset);if(!filtered)lastPos.current.set(key,{x:pos.x,y:pos.y});return <div key={key} className={cn('vp-orbit-disc',pos.visible && 'visible',filtered && 'filtered')} style={{'--dx':pos.x,'--dy':pos.y} as CSSProperties} aria-hidden={!s.expanded || changing || !pos.visible}>
        <Button variant="ghost" className="vp-select-disc" aria-label={`${t('选中碟片')} ${disc+1}`} tabIndex={s.expanded && !changing && pos.visible ? 0 : -1} onClick={()=>{if(genre!==s.style)dispatch({type:'style',style:genre});dispatch({type:'select',disc});}}><Record genre={genre} disc={disc} spinning={spinning && drum.playing?.style===genre && drum.playing.disc === disc}/></Button>
        <Button variant="ghost" className="vp-preview-play" title={`${t('试听碟片')} ${disc+1}`} aria-label={`${t(previewOn(genre,disc) ? '停止试听' : '试听碟片')} ${disc+1}`} aria-pressed={previewOn(genre,disc)} disabled={live} tabIndex={s.expanded && !changing && pos.visible && !live ? 0 : -1} onClick={()=>drumEngine.preview(genre,disc)}><PlaybackIcon playing={previewOn(genre,disc)}/></Button>
        <Button variant="ghost" className="vp-star" aria-label={`${t(starred(genre,disc)?'取消收藏':'收藏碟片')} ${t(VINYL_STYLES[genre] ?? '碟片')} ${disc+1}`} aria-pressed={starred(genre,disc)} tabIndex={s.expanded && !changing && pos.visible ? 0 : -1} onClick={()=>star(genre,disc)}><Star/></Button>
      </div>;})}
      {departing?.expanded && departing.discs.slice(departing.offset,departing.offset+5).map((disc,i)=>{const pos=discPosition(i,0);return <div key={`departing-${disc}`} className="vp-orbit-disc vp-orbit-departing" aria-hidden="true" style={{'--dx':pos.x,'--dy':pos.y} as CSSProperties}><Record genre={departing.style} disc={disc} spinning={false}/></div>;})}
      <div className="vp-port top"/><div className="vp-port bottom"/>
      <div className="vp-scroll"><Button variant="ghost" size="icon" aria-label={t('上一张碟片')} disabled={offset===0} onClick={()=>scroll(-1)}><ChevronUp/></Button><span>{count ? `${offset+1}–${Math.min(offset+5,count)} / ${count}` : t(favoriteView?'暂无匹配收藏':'该拍号暂无碟片')}</span><Button variant="ghost" size="icon" aria-label={t('下一张碟片')} disabled={offset>=count-5} onClick={()=>scroll(1)}><ChevronDown/></Button></div>
    </div>
    {favoriteError && <div className="vp-favorite-error" role="status">{t('收藏读写失败')}</div>}
    {menu && createPortal(<div ref={menuRef} data-language-value="" className="float-card vp-style-menu" role="dialog" aria-label={t('选择风格')} style={{...menu,maxHeight:window.innerHeight-menu.top-12}}><div className="float-card-head">{t('选择风格')}<Button variant="ghost" className="float-close" aria-label={t('关闭风格选择')} onClick={()=>setMenu(null)}>×</Button></div>{VINYL_STYLES.map((name,i)=><Button key={name} variant="ghost" className="vp-style-option" aria-pressed={s.style===i} onClick={()=>switchStyle(i)}><span className="vp-style-cover"><Cover genre={i}/></span><span>{t(name)}</span><small>{visibleDiscs(data.styles[i]?.discs ?? [], bass, ts).length}</small>{s.style===i && <Check/>}</Button>)}</div>,document.body)}
  </div>;
}
