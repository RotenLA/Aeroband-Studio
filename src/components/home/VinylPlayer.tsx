import { useEffect, useReducer, useRef, useState, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import { ChevronUp, ChevronDown, Check } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useLanguage } from '@/components/LanguageProvider';
import { cn } from '@/lib/utils';
import { discPosition, DISCS_PER_STYLE, initialVinylState, vinylReducer, VINYL_STYLES } from '@/lib/vinyl';
import jazz from '@/assets/vinyl/jazz.wav';
import rock from '@/assets/vinyl/rock.wav';
import funk from '@/assets/vinyl/funk.wav';
import pop from '@/assets/vinyl/pop.wav';
import blues from '@/assets/vinyl/blues.wav';
const DEMOS = [jazz, rock, funk, pop, blues];

function PlaybackIcon({ playing }: { playing: boolean }) {
  return <svg viewBox="0 0 24 24" aria-hidden="true" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round">{playing ? <><rect x="6" y="5" width="4" height="14" rx="1"/><rect x="14" y="5" width="4" height="14" rx="1"/></> : <path d="M8 5 20 12 8 19Z"/>}</svg>;
}

function Cover({ genre }: { genre: number }) {
  return <svg viewBox="0 0 100 100" className={`vp-cover vp-genre-${genre}`} aria-hidden="true">
    <circle cx="50" cy="50" r="50" className="vp-cover-base" />
    {genre === 0 && <><path d="M0 70h100v30H0zM12 70V45h12v25m8 0V30h10v40m8 0V50h13v20m8 0V22h12v48" className="vp-art-dark"/><circle cx="72" cy="28" r="10" className="vp-art-light"/><path d="M24 58q-8 20 5 20t10-22V27l12 6-6 10-8-4" className="vp-art-line"/></>}
    {genre === 1 && <><path d="M57 7 25 55h24l-9 38 39-53H55z" className="vp-art-light"/><path d="m0 20 100 60M0 35l100 60M0 5l100 60" className="vp-art-line"/></>}
    {genre === 2 && <><circle cx="35" cy="45" r="27" className="vp-art-dark"/><circle cx="68" cy="63" r="25" className="vp-art-light"/><path d="M0 72q25-40 50 0t50 0M0 83q25-40 50 0t50 0" className="vp-art-line"/></>}
    {genre === 3 && <><circle cx="69" cy="29" r="17" className="vp-art-light"/><path d="m0 80 27-42 27 28 15-14 31 34v14H0z" className="vp-art-dark"/><path d="m0 84 25-15 29 15 22-10 24 12" className="vp-art-line"/></>}
    {genre === 4 && <><path d="M0 75q25-18 50 0t50 0v25H0z" className="vp-art-dark"/><path d="M53 22v35q17-5 17 10t-17 15q-19 0-17-14t12-11V22z" className="vp-art-light"/><path d="M17 15v60m8-60v60m57-60v60" className="vp-art-line"/></>}
    <text x="50" y="15" textAnchor="middle" className="vp-label-brand">AEROBAND</text><text x="50" y="92" textAnchor="middle" className="vp-label-number">STUDIO</text>
  </svg>;
}
function Record({ genre, disc, spinning }: { genre: number; disc: number; spinning: boolean }) {
  return <div className={cn('vp-record', spinning && 'spinning')}><div className="vp-record-spin"><Cover genre={genre}/><div className="vp-record-grooves"/><div className="vp-centre-label"/><svg viewBox="0 0 100 100" className="vp-record-number" aria-hidden="true"><text x="50" y="50" textAnchor="middle" dominantBaseline="central">{String(disc + 1).padStart(2,'0')}</text></svg></div><div className="vp-record-sheen"/><div className="vp-record-hole"/></div>;
}
export function VinylPlayer({ style, closeSignal, onOpen }: { style: CSSProperties; closeSignal?: number; onOpen: () => void }) {
  const { t } = useLanguage();
  const [s, dispatch] = useReducer(vinylReducer, initialVinylState);
  const [menu, setMenu] = useState<{left:number;top:number} | null>(null);
  const [changing, setChanging] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const audio = useRef<HTMLAudioElement | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const wheelTime = useRef(0);
  useEffect(() => { const a = new Audio(); a.loop = true; audio.current = a; return () => { a.pause(); audio.current = null; if(timer.current) clearTimeout(timer.current); }; }, []);
  useEffect(() => { const a = audio.current; if(!a) return; a.pause(); if(s.playing === null) return; a.src = DEMOS[s.style] ?? jazz; a.playbackRate = .9 + s.playing * .025; void a.play().catch(() => dispatch({type:'stop'})); },[s.playing,s.style]);
  useEffect(() => { dispatch({type:'close'}); setMenu(null); },[closeSignal]);
  useEffect(() => { const outside = (e: PointerEvent) => { if(e.target instanceof Node && !root.current?.contains(e.target) && !menuRef.current?.contains(e.target)) { setMenu(null); dispatch({type:'close'}); } }; document.addEventListener('pointerdown',outside); const escape = (e:KeyboardEvent) => { if(e.key === 'Escape') {setMenu(null);dispatch({type:'close'});} }; document.addEventListener('keydown',escape); return () => {document.removeEventListener('pointerdown',outside);document.removeEventListener('keydown',escape);}; },[]);
  const switchStyle = (genre:number) => { if(timer.current) clearTimeout(timer.current); setMenu(null); dispatch({type:'stop'}); if(!s.expanded) { dispatch({type:'style',style:genre}); return; } setChanging(true); timer.current = setTimeout(() => {dispatch({type:'style',style:genre});setChanging(false);},420); };
  const play = (disc:number) => dispatch({type:'play',disc});
  return <div ref={root} data-language-value="" className={cn('vinyl-player', s.expanded && !changing && 'expanded', changing && 'changing')} style={style} data-style={s.style} data-selected={s.selected} data-playing={s.playing ?? 'none'}>
    <div className="vp-machine"><div className="vp-frame"><div className="vp-inner-edge"/>
      <div className="vp-loaded"><Record genre={s.style} disc={s.selected} spinning={s.playing === s.selected}/>
      <Button variant="ghost" className="vp-main-play" tabIndex={s.expanded || changing ? -1 : 0} title={t(s.playing === s.selected ? '暂停' : '播放选中碟片')} aria-label={t(s.playing === s.selected ? '暂停' : '播放选中碟片')} aria-pressed={s.playing === s.selected} onClick={()=>play(s.selected)}><PlaybackIcon playing={s.playing === s.selected}/></Button></div>
      <div className="vp-glass"/><i className="vp-screw tl"/><i className="vp-screw tr"/><i className="vp-screw bl"/><i className="vp-screw br"/>
    </div><div className="vp-side"><Button variant="ghost" className="vp-side-key" aria-label={t('选择碟片')} aria-expanded={s.expanded} onClick={()=>{ if(!s.expanded) onOpen(); dispatch({type:'expand'}); }}>{t('选择碟片')}</Button><Button variant="ghost" className="vp-side-key" aria-label={t('选择风格')} aria-expanded={!!menu} onClick={e=>{ if(menu) {setMenu(null);return;} onOpen();const r=e.currentTarget.getBoundingClientRect(); setMenu({left:Math.max(12,Math.min(r.right+12,window.innerWidth-224)),top:Math.max(72,Math.min(r.top,window.innerHeight-310))}); }}>{t('选择风格')}</Button></div></div>
    <div className="vp-orbit" onWheel={e=>{if(!s.expanded || changing)return;e.preventDefault();if(Date.now()-wheelTime.current<180)return;wheelTime.current=Date.now();dispatch({type:'scroll',direction:e.deltaY});}}>
      {Array.from({length:DISCS_PER_STYLE},(_,disc)=>{const p=discPosition(disc,s.offset);return <div key={`${s.style}-${disc}`} className={cn('vp-orbit-disc',p.visible && 'visible')} style={{'--dx':p.x,'--dy':p.y} as CSSProperties} aria-hidden={!s.expanded || changing || !p.visible}>
        <Button variant="ghost" className="vp-select-disc" aria-label={`${t('选中碟片')} ${disc+1}`} tabIndex={s.expanded && !changing && p.visible ? 0 : -1} onClick={()=>dispatch({type:'select',disc})}><Record genre={s.style} disc={disc} spinning={s.playing === disc}/></Button>
        <Button variant="ghost" className="vp-preview-play" title={`${t('试听碟片')} ${disc+1}`} aria-label={`${t(s.playing === disc ? '暂停试听' : '试听碟片')} ${disc+1}`} aria-pressed={s.playing===disc} tabIndex={s.expanded && !changing && p.visible ? 0 : -1} onClick={()=>play(disc)}><PlaybackIcon playing={s.playing === disc}/></Button>
      </div>;})}
      <div className="vp-port top"/><div className="vp-port bottom"/>
      <div className="vp-scroll"><Button variant="ghost" size="icon" aria-label={t('上一张碟片')} disabled={s.offset===0} onClick={()=>dispatch({type:'scroll',direction:-1})}><ChevronUp/></Button><span>{s.offset+1}–{s.offset+5} / 10</span><Button variant="ghost" size="icon" aria-label={t('下一张碟片')} disabled={s.offset===5} onClick={()=>dispatch({type:'scroll',direction:1})}><ChevronDown/></Button></div>
    </div>
    {menu && createPortal(<div ref={menuRef} data-language-value="" className="float-card vp-style-menu" role="dialog" aria-label={t('选择风格')} style={menu}><div className="float-card-head">{t('选择风格')}<Button variant="ghost" className="float-close" aria-label={t('关闭风格选择')} onClick={()=>setMenu(null)}>×</Button></div>{VINYL_STYLES.map((name,i)=><Button key={name} variant="ghost" className="vp-style-option" aria-pressed={s.style===i} onClick={()=>switchStyle(i)}><span className="vp-style-cover"><Cover genre={i}/></span><span>{t(name)}</span><small>10</small>{s.style===i && <Check/>}</Button>)}</div>,document.body)}
  </div>;
}
