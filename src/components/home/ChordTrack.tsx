import { useEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type MouseEvent } from 'react';
import { createPortal } from 'react-dom';
import { Button } from '@/components/ui/button';
import { useLanguage } from '@/components/LanguageProvider';
import bassSwitchPhoto from '@/assets/home/bass-switch-reference.png';
import { cn } from '@/lib/utils';
import { ACCIDENTALS, CHORD_ATTRS, LETTERS, chordName, type Chord } from '@/lib/chords';
import { drumEngine } from '@/lib/drumEngine';
import { SettingSelect } from '@/components/ui/setting-select';
import { TRACK_TS, cellsPerBar, type TrackTs, type ChordPages, type ChordSection } from '@/lib/chordTrack';

import { ProgressionLibrary } from './ProgressionLibrary';
import { SongbookPanel } from './SongbookPanel';
import { defaultSong, progressionSchema, songSchema, type Song } from '@/lib/songbook';

type Props = { pages: ChordPages; onPages: (pages: ChordPages) => void; style: CSSProperties; bass: boolean; ts: TrackTs; usable: boolean; closeSignal?: number; onBass: (v: boolean) => void; onTs: (ts: TrackTs) => void; onOpen: () => void };

export function ChordTrack({ pages, onPages, style, bass, ts, usable, closeSignal, onBass, onTs, onOpen }: Props) {
  const { t } = useLanguage();
  const drum = useSyncExternalStore(drumEngine.subscribe, drumEngine.getSnapshot, drumEngine.getSnapshot);
  const [tab,setTab]=useState<ChordSection>('verse');
  useEffect(()=>{if(drum.chordSection)setTab(drum.chordSection);},[drum.chordSection]);
  const page = { ...pages[tab], length: 8 as const }, bars = page.bars;
  const onBars = (bars: (Chord | null)[][]) => { const page={bars,length:8 as const};onPages({...pages,[tab]:page}); };
  const [mode,setMode]=useState<'track'|'song'>('track');
  const [song,setSong]=useState<Song>(defaultSong);
  const [songOpen,setSongOpen]=useState(false);
  const [trackName,setTrackName]=useState('和弦进行');
  useEffect(()=>{return()=>drumEngine.setSongMode(null);},[]);
  useEffect(()=>{if(!usable){setSongOpen(false);drumEngine.halt();}},[usable]);
  const changeMode=(next:'track'|'song')=>{setMode(next);setSongOpen(next==='song');drumEngine.setSongMode(next==='song'?song:null);if(next==='song')onTs(song.ts);};
  const [channelMenu, setChannelMenu] = useState<CSSProperties | null>(null);
  const [edit, setEdit] = useState<{ bar: number; cell: number; pos: CSSProperties } | null>(null);
  const [draft, setDraft] = useState<Chord>({ letter: 5, acc: 0, attr: 1 });
  const [tsMenu, setTsMenu] = useState<CSSProperties | null>(null);
  const card = useRef<HTMLDivElement>(null);
  const root = useRef<HTMLDivElement>(null);
  const active = bass && usable;
  const n = cellsPerBar(ts);
  useEffect(() => { setEdit(null); setTsMenu(null); setChannelMenu(null); setSongOpen(false); }, [closeSignal]);
  useEffect(() => { if (!active) { setEdit(null); setTsMenu(null); setChannelMenu(null); } }, [active]);
  useEffect(() => {
    const out = (e: PointerEvent) => { if (e.target instanceof Element && e.target.closest('[data-radix-popper-content-wrapper]')) return; if (e.target instanceof Node && !card.current?.contains(e.target) && !root.current?.contains(e.target)) { setEdit(null); setTsMenu(null); setChannelMenu(null); } };
    document.addEventListener('pointerdown', out); return () => document.removeEventListener('pointerdown', out);
  }, []);
  const anchor = (e: MouseEvent<HTMLElement>, w: number, h: number): CSSProperties => {
    const r = e.currentTarget.getBoundingClientRect();
    const top = r.top - h - 8 >= 72 ? r.top - h - 8 : Math.min(r.bottom + 8, window.innerHeight - h - 12);
    return { left: Math.max(12, Math.min(r.left + r.width / 2 - w / 2, window.innerWidth - w - 12)), top, width: w };
  };
  const openCell = (bar: number, cell: number, e: MouseEvent<HTMLElement>) => {
    onOpen(); setTsMenu(null); setChannelMenu(null);
    setDraft(bars[bar]?.[cell] ?? { letter: 5, acc: 0, attr: 1 });
    const pos = anchor(e, 360, 470);
    setEdit(o => (o && o.bar === bar && o.cell === cell ? null : { bar, cell, pos }));
  };
  const put = (c: Chord | null) => { if (!edit) return; onBars(bars.map((bar, i) => i === edit.bar ? bar.map((x, j) => (j === edit.cell ? c : x)) : bar)); setEdit(null); };
  const barLength = ts[0] * 4 / ts[1];
  const playBar = Math.floor(drum.trackBeat / barLength) % page.length;
  const playCell = Math.floor((drum.trackBeat % barLength) / (barLength / n));
  const playing = active && !!drum.playing && drum.chordSection===tab;
  const beat = (i: number) => (ts[1] === 8 ? i % 3 === 0 : true);
  return <div ref={root} data-language-value="" className={cn('chord-track', !active && 'off', active && 'expanded')} style={style} data-ts={`${ts[0]}/${ts[1]}`} aria-label={t('和弦轨')}>
    <div className="ct-drawer" data-length={page.length} aria-hidden={!active}>
    <div className="ct-tabs">{mode==='song'?<ProgressionLibrary kind="song" value={song} schema={songSchema} onChange={s=>{setSong(s);drumEngine.updateSong(s);onTs(s.ts);}}/>:<ProgressionLibrary kind="track" value={{version:1,name:trackName,ts:[...ts],bars,pages:{verse:pages.verse.bars,chorus:pages.chorus.bars,bridge:pages.bridge.bars}}} schema={progressionSchema} onChange={p=>{setTrackName(p.name);if(p.pages){onPages({verse:{bars:p.pages.verse,length:8},chorus:{bars:p.pages.chorus,length:8},bridge:{bars:p.pages.bridge,length:8}});}else onBars(p.bars);onTs(p.ts);}}/>}<div className="ct-length"><button type="button" aria-pressed={mode==='track'} onClick={()=>changeMode('track')}>{t('轨道模式')}</button><button type="button" aria-pressed={mode==='song'} onClick={()=>{onOpen();changeMode('song');}}>{t('歌本模式')}</button></div></div>
    {mode==='track'&&<div className="ct-section-tabs" role="tablist" aria-label={t('伴奏段落')}>{(['verse','chorus','bridge'] as const).map(k=><button type="button" role="tab" aria-selected={tab===k} key={k} onClick={()=>setTab(k)}>{t(k==='verse'?'主歌':k==='chorus'?'副歌':'桥段')}</button>)}</div>}
    <div className="ct-bars">{Array.from({ length: page.length }, (_, bar) => <div className={cn("ct-bar", playing && playBar === bar && "playing")} key={bar} data-bar={bar + 1}>
      <span className="ct-num">{bar + 1}</span>{playing && playBar === bar && <i className="ct-playhead" style={{ left: `${playCell / n * 100}%` }} aria-hidden="true" />}
      <span className="ct-dots" aria-hidden="true">{Array.from({ length: ts[0] }, (_, i) => <i key={i} className={cn(beat(i) && 'strong')} />)}</span>
      <div className="ct-cells" style={{ ['--cells' as string]: n } as CSSProperties}>{Array.from({ length: n }, (_, cell) => {
        const c = bars[bar]?.[cell] ?? null;
        return <Button variant="ghost" type="button" key={cell} disabled={!active} className={cn('ct-cell', !c && 'empty', edit?.bar === bar && edit.cell === cell && 'on', playing && playBar === bar && playCell === cell && 'playing')} aria-label={`${t('第')} ${bar + 1} ${t('小节')} ${t('第')} ${cell + 1} ${t('拍')} ${c ? chordName(c) : t('空')}`} onClick={e => openCell(bar, cell, e)}><b>{c ? <>{chordName(c).match(/^[A-G](?:##|bb|#|b)?/)?.[0]}<small>{chordName(c).replace(/^[A-G](?:##|bb|#|b)?/, '')}</small></> : '—'}</b></Button>;
      })}</div>
    </div>)}</div>
    <i className="ct-screw tl"/><i className="ct-screw tr"/><i className="ct-screw bl"/><i className="ct-screw br"/>
    </div>
    <div className="ct-side">
      <button type="button" className="ct-cap" aria-label={t("贝斯输出设置")} onClick={e => { onOpen(); setEdit(null); setTsMenu(null); setChannelMenu(channelMenu ? null : anchor(e, 220, 160)); }}>{t('伴奏')}</button>
      <i className={cn('ct-led', bass && 'on')} aria-hidden="true" />
      <Button variant="ghost" type="button" disabled={!usable} className={cn('ct-toggle', bass && 'on')} aria-pressed={bass} aria-label={t(bass ? '关闭贝斯' : '打开贝斯')} onClick={() => onBass(!bass)}><img className="ct-switch-photo" src={bassSwitchPhoto} width={116} height={107} alt="" draggable={false} /></Button>
      <span className="ct-cap small">{bass ? 'ON' : 'OFF'}</span>
      <hr />
      <Button variant="ghost" type="button" className="ct-ts" disabled={!active} aria-label={`${t('拍号')} ${ts[0]}/${ts[1]}`} aria-expanded={!!tsMenu} onClick={e => { setEdit(null); setChannelMenu(null); if (tsMenu) { setTsMenu(null); return; } onOpen(); setTsMenu(anchor(e, 150, 260)); }}>{ts[0]}/{ts[1]}</Button>
    </div>
    {songOpen && <SongbookPanel song={song} onSong={setSong} onClose={()=>setSongOpen(false)} usable={usable} active={active} onTs={onTs}/>}
    {!usable && <span className="ct-note">{t('仅手动挡或未连接时可用')}</span>}
    {channelMenu && createPortal(<div ref={card} data-language-value="" className="float-card hp-panel ct-ts-menu" style={channelMenu} role="dialog" aria-label={t('贝斯输出设置')}>
      <div className="float-card-head">{t('贝斯输出设置')}<Button variant="ghost" className="float-close" aria-label={t('关闭贝斯设置')} onClick={() => setChannelMenu(null)}>×</Button></div>
      <label>{t('MIDI 通道')}<SettingSelect value={drum.bassChannel} onChange={e => drumEngine.setBass(active, +e.target.value)}>{Array.from({length:16}, (_,i) => <option key={i} value={i}>{i+1}</option>)}</SettingSelect></label>
      <p className="ct-midi-info">CC0 = 0 · PG = 82</p>
    </div>, document.body)}
    {tsMenu && createPortal(<div ref={card} data-language-value="" className="float-card hp-panel ct-ts-menu" style={tsMenu} role="dialog" aria-label={t('拍号')}>
      <div className="float-card-head">{t('拍号')}<Button variant="ghost" className="float-close" aria-label={t('关闭拍号选择')} onClick={() => setTsMenu(null)}>×</Button></div>
      <div className="ct-ts-options">{TRACK_TS.map(x => <button type="button" key={`${x[0]}/${x[1]}`} className={cn('chord-opt', x[0] === ts[0] && x[1] === ts[1] && 'on')} onClick={() => { onTs(x); setTsMenu(null); }}>{x[0]}/{x[1]}</button>)}</div>
    </div>, document.body)}
    {edit && createPortal(<div ref={card} data-language-value="" className="float-card hp-panel hp-chord" style={edit.pos} role="dialog" aria-label={t('选择和弦')}>
      <div className="float-card-head"><span>{`${t('第')} ${edit.bar + 1} ${t('小节')} · ${t('第')} ${edit.cell + 1} ${t('拍')}`}<small> {chordName(draft)}</small></span><Button variant="ghost" className="float-close" aria-label={t('关闭和弦选择')} onClick={() => setEdit(null)}>×</Button></div>
      <h3 className="hp-section-title">{t('根音')}</h3>
      <div className="chord-grid g7">{LETTERS.map((l, i) => <button type="button" key={l} className={cn('chord-opt', draft.letter === i && 'on')} onClick={() => setDraft(d => ({ ...d, letter: i }))}>{l}</button>)}</div>
      <h3 className="hp-section-title">{t('升降号')}</h3>
      <div className="chord-grid g5">{ACCIDENTALS.map(a => <button type="button" key={a.id} className={cn('chord-opt', draft.acc === a.id && 'on')} aria-label={a.text || t('还原')} onClick={() => setDraft(d => ({ ...d, acc: a.id }))}>{a.label}</button>)}</div>
      <h3 className="hp-section-title">{t('属性')}</h3>
      <div className="chord-grid g5">{CHORD_ATTRS.map((a, i) => <button type="button" key={a} className={cn('chord-opt', draft.attr === i && 'on')} onClick={() => setDraft(d => ({ ...d, attr: i }))}>{a}</button>)}</div>
      <div className="ct-actions"><Button type="button" variant="outline" onClick={() => put(null)}>{t('清除')}</Button><Button type="button" className="chord-apply" onClick={() => put(draft)}>{t('填入')}</Button></div>
    </div>, document.body)}
  </div>;
}
