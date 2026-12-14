import { useEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type MouseEvent } from 'react';
import { createPortal } from 'react-dom';
import { Button } from '@/components/ui/button';
import { useLanguage } from '@/components/LanguageProvider';
import { JewelLamp, MetalToggle } from './MetalToggle';
import { cn } from '@/lib/utils';
import { ACCIDENTALS, CHORD_ATTRS, LETTERS, chordName, type Chord } from '@/lib/chords';
import { drumEngine } from '@/lib/drumEngine';
import { SettingSelect } from '@/components/ui/setting-select';
import { SCALE_NAMES } from '@/lib/songbook';
import { TRACK_TS, SCALE_ROOTS, type TrackScale, cellsPerBar, type TrackTs, type ChordPages, type ChordSection } from '@/lib/chordTrack';

type Props = { scale: TrackScale; onScale: (s: TrackScale) => void; pages: ChordPages; segmented: boolean; onSegmented: (v: boolean) => void; onPages: (pages: ChordPages) => void; style: CSSProperties; bass: boolean; ts: TrackTs; usable: boolean; closeSignal?: number; onBass: (v: boolean) => void; onTs: (ts: TrackTs) => void; onOpen: () => void };

export function ChordTrack({ scale, onScale, pages, onPages, segmented, onSegmented, style, bass, ts, usable, closeSignal, onBass, onTs, onOpen }: Props) {
  const { t } = useLanguage();
  const drum = useSyncExternalStore(drumEngine.subscribe, drumEngine.getSnapshot, drumEngine.getSnapshot);
  const [tab, setTab] = useState<ChordSection>('verse');
  const selectedTab = segmented ? tab : 'verse';
  const page = pages[selectedTab], bars = page.bars;
  const onBars = (bars: (Chord | null)[][]) => onPages({ ...pages, [selectedTab]: { ...page, bars } });
  useEffect(() => { if (segmented && drum.chordSection) setTab(drum.chordSection); }, [drum.chordSection, segmented]);
  const [channelMenu, setChannelMenu] = useState<CSSProperties | null>(null);
  const [edit, setEdit] = useState<{ bar: number; cell: number; pos: CSSProperties } | null>(null);
  const [draft, setDraft] = useState<Chord>({ letter: 5, acc: 0, attr: 1 });
  const [tsMenu, setTsMenu] = useState<CSSProperties | null>(null);
  const [scaleMenu, setScaleMenu] = useState<{ kind: 'root' | 'scale'; pos: CSSProperties } | null>(null);
  const card = useRef<HTMLDivElement>(null);
  const root = useRef<HTMLDivElement>(null);
  const active = bass && usable;
  const n = cellsPerBar(ts);
  useEffect(() => { setEdit(null); setTsMenu(null); setChannelMenu(null); setScaleMenu(null); }, [closeSignal]);
  useEffect(() => { if (!bass) setScaleMenu(null); }, [bass]);
  useEffect(() => { if (!active) { setEdit(null); setTsMenu(null); } }, [active]);
  useEffect(() => {
    const out = (e: PointerEvent) => { if (e.target instanceof Element && e.target.closest('[data-radix-popper-content-wrapper]')) return; if (e.target instanceof Node && !card.current?.contains(e.target) && !root.current?.contains(e.target)) { setEdit(null); setTsMenu(null); setChannelMenu(null); setScaleMenu(null); } };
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
  const playing = active && !!drum.playing && drum.chordSection !== null && (!segmented || drum.chordSection === selectedTab);
  const beat = (i: number) => (ts[1] === 8 ? i % 3 === 0 : true);
  return <div ref={root} data-language-value="" className={cn('chord-track', !bass && 'off', bass && 'expanded', !usable && 'locked')} style={style} data-ts={`${ts[0]}/${ts[1]}`} aria-label={t('和弦轨')}>
    <div className="ct-drawer" data-length={page.length} aria-hidden={!bass}>
    <div className="ct-tabs"><label className="ct-segment-control"><span>{t('分段')}</span><Button variant="ghost" type="button" role="switch" className={cn('ct-toggle ct-segment-toggle', segmented && 'on')} aria-label={t('分段和弦')} aria-checked={segmented} disabled={!active} onClick={() => { setEdit(null); setTsMenu(null); setChannelMenu(null); onSegmented(!segmented); }}><MetalToggle on={segmented} horizontal/></Button></label><div className="ct-section-tabs" role="tablist" aria-label={t('伴奏段落')}>{(['verse','chorus','bridge'] as const).map(k => <button type="button" role="tab" aria-selected={segmented && selectedTab === k} disabled={!active || !segmented} key={k} onClick={() => setTab(k)}>{t(k === 'verse' ? '主歌' : k === 'chorus' ? '副歌' : '桥段')}</button>)}</div><div className="ct-length">{([4,8] as const).map(length => <button type="button" key={length} aria-pressed={page.length === length} disabled={!active} onClick={() => onPages({ ...pages, [selectedTab]: { ...page, length } })}>{length} {t('小节')}</button>)}</div></div>
    <div className="ct-bars">{Array.from({ length: page.length }, (_, bar) => <div className={cn("ct-bar", playing && playBar === bar && "playing")} key={bar} data-bar={bar + 1}>
      <span className="ct-num">{bar + 1}</span>{playing && playBar === bar && <i className="ct-playhead" style={{ left: `${playCell / n * 100}%` }} aria-hidden="true" />}
      <span className="ct-dots" aria-hidden="true">{Array.from({ length: ts[0] }, (_, i) => <i key={i} className={cn(beat(i) && 'strong')} />)}</span>
      <div className="ct-cells" style={{ ['--cells' as string]: n } as CSSProperties}>{Array.from({ length: n }, (_, cell) => {
        const c = bars[bar]?.[cell] ?? null;
        return <Button variant="ghost" type="button" key={cell} disabled={!active} className={cn('ct-cell', !c && 'empty', edit?.bar === bar && edit.cell === cell && 'on', playing && playBar === bar && playCell === cell && 'playing')} aria-label={`${t('第')} ${bar + 1} ${t('小节')} ${t('第')} ${cell + 1} ${t('拍')} ${c ? chordName(c) : t('空')}`} onClick={e => openCell(bar, cell, e)}><b>{c ? <>{chordName(c).match(/^[A-G](?:##|bb|#|b)?/)?.[0]}<small>{chordName(c).replace(/^[A-G](?:##|bb|#|b)?/, '')}</small></> : '—'}</b></Button>;
      })}</div>
    </div>)}</div>
    <i className="ct-screw tl"/><i className="ct-screw tr"/><i className="ct-screw bl"/><i className="ct-screw br"/>
    {!usable && <span className="ct-note">{t('半自动/自动挡下由一键和弦控制。')}</span>}
    </div>
    <div className="ct-scale" aria-hidden={!bass}>
      <span className="ct-scale-label">{t('音阶')}</span>
      {(['root', 'scale'] as const).map(kind => <button type="button" key={kind} className="ct-scale-pick" disabled={!bass} aria-expanded={scaleMenu?.kind === kind} aria-label={`${t(kind === 'root' ? '根音' : '调式')} ${kind === 'root' ? SCALE_ROOTS[scale.root] : t(SCALE_NAMES[scale.scale] ?? '')}`} onClick={e => { setEdit(null); setTsMenu(null); setChannelMenu(null); if (scaleMenu?.kind === kind) { setScaleMenu(null); return; } onOpen(); setScaleMenu({ kind, pos: anchor(e, kind === 'root' ? 300 : 260, kind === 'root' ? 200 : 300) }); }}>{kind === 'root' ? SCALE_ROOTS[scale.root] : t(SCALE_NAMES[scale.scale] ?? '')}</button>)}
    </div>
    <div className="ct-side">
      <button type="button" className="ct-cap" aria-label={t("贝斯输出设置")} onClick={e => { onOpen(); setEdit(null); setTsMenu(null); setChannelMenu(channelMenu ? null : anchor(e, 220, 160)); }}>{t('伴奏')}</button>
      <JewelLamp on={bass} />
      <Button variant="ghost" type="button" className={cn('ct-toggle', bass && 'on')} aria-pressed={bass} aria-label={t(bass ? '关闭贝斯' : '打开贝斯')} onClick={() => onBass(!bass)}><MetalToggle on={bass}/></Button>
      <span className="ct-cap small">{bass ? 'ON' : 'OFF'}</span>
      <hr />
      <Button variant="ghost" type="button" className="ct-ts" disabled={!active} aria-label={`${t('拍号')} ${ts[0]}/${ts[1]}`} aria-expanded={!!tsMenu} onClick={e => { setEdit(null); setChannelMenu(null); if (tsMenu) { setTsMenu(null); return; } onOpen(); setTsMenu(anchor(e, 150, 260)); }}>{ts[0]}/{ts[1]}</Button>
    </div>
    {channelMenu && createPortal(<div ref={card} data-language-value="" className="float-card hp-panel ct-ts-menu" style={channelMenu} role="dialog" aria-label={t('贝斯输出设置')}>
      <div className="float-card-head">{t('贝斯输出设置')}<Button variant="ghost" className="float-close" aria-label={t('关闭贝斯设置')} onClick={() => setChannelMenu(null)}>×</Button></div>
      <label>{t('MIDI 通道')}<SettingSelect value={drum.bassChannel} onChange={e => drumEngine.setBass(bass, +e.target.value)}>{Array.from({length:16}, (_,i) => <option key={i} value={i}>{i+1}</option>)}</SettingSelect></label>
      <p className="ct-midi-info">CC0 = 0 · PG = 82</p>
    </div>, document.body)}
    {tsMenu && createPortal(<div ref={card} data-language-value="" className="float-card hp-panel ct-ts-menu" style={tsMenu} role="dialog" aria-label={t('拍号')}>
      <div className="float-card-head">{t('拍号')}<Button variant="ghost" className="float-close" aria-label={t('关闭拍号选择')} onClick={() => setTsMenu(null)}>×</Button></div>
      <div className="ct-ts-options">{TRACK_TS.map(x => <button type="button" key={`${x[0]}/${x[1]}`} className={cn('chord-opt', x[0] === ts[0] && x[1] === ts[1] && 'on')} onClick={() => { onTs(x); setTsMenu(null); }}>{x[0]}/{x[1]}</button>)}</div>
    </div>, document.body)}
    {scaleMenu && createPortal(<div ref={card} data-language-value="" className="float-card hp-panel ct-ts-menu" style={scaleMenu.pos} role="dialog" aria-label={t(scaleMenu.kind === 'root' ? '根音' : '调式')}>
      <div className="float-card-head">{t(scaleMenu.kind === 'root' ? '根音' : '调式')}<Button variant="ghost" className="float-close" aria-label={t('关闭音阶选择')} onClick={() => setScaleMenu(null)}>×</Button></div>
      {scaleMenu.kind === 'root'
        ? <div className="chord-grid g4">{SCALE_ROOTS.map((r, i) => <button type="button" key={r} className={cn('chord-opt', scale.root === i && 'on')} onClick={() => { onScale({ ...scale, root: i }); setScaleMenu(null); }}>{r}</button>)}</div>
        : <div className="ct-ts-options">{SCALE_NAMES.map((n, i) => <button type="button" key={n} className={cn('chord-opt', scale.scale === i && 'on')} onClick={() => { onScale({ ...scale, scale: i }); setScaleMenu(null); }}>{t(n)}</button>)}</div>}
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
