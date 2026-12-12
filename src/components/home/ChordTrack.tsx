import { useEffect, useRef, useState, type CSSProperties, type MouseEvent } from 'react';
import { createPortal } from 'react-dom';
import { Button } from '@/components/ui/button';
import { useLanguage } from '@/components/LanguageProvider';
import { cn } from '@/lib/utils';
import { ACCIDENTALS, CHORD_ATTRS, LETTERS, chordName, type Chord } from '@/lib/chords';
import { DEMO_TRACK, TRACK_BARS, TRACK_TS, cellsPerBar, type TrackTs } from '@/lib/chordTrack';

type Props = { style: CSSProperties; bass: boolean; ts: TrackTs; usable: boolean; closeSignal?: number; onBass: (v: boolean) => void; onTs: (ts: TrackTs) => void; onOpen: () => void };

export function ChordTrack({ style, bass, ts, usable, closeSignal, onBass, onTs, onOpen }: Props) {
  const { t } = useLanguage();
  const [bars, setBars] = useState(DEMO_TRACK);
  const [edit, setEdit] = useState<{ bar: number; cell: number; pos: CSSProperties } | null>(null);
  const [draft, setDraft] = useState<Chord>({ letter: 5, acc: 0, attr: 1 });
  const [tsMenu, setTsMenu] = useState<CSSProperties | null>(null);
  const card = useRef<HTMLDivElement>(null);
  const root = useRef<HTMLDivElement>(null);
  const active = bass && usable;
  const n = cellsPerBar(ts);
  useEffect(() => { setEdit(null); setTsMenu(null); }, [closeSignal]);
  useEffect(() => { if (!active) setEdit(null); }, [active]);
  useEffect(() => {
    const out = (e: PointerEvent) => { if (e.target instanceof Node && !card.current?.contains(e.target) && !root.current?.contains(e.target)) { setEdit(null); setTsMenu(null); } };
    document.addEventListener('pointerdown', out); return () => document.removeEventListener('pointerdown', out);
  }, []);
  const anchor = (e: MouseEvent<HTMLElement>, w: number, h: number): CSSProperties => {
    const r = e.currentTarget.getBoundingClientRect();
    const top = r.top - h - 8 >= 72 ? r.top - h - 8 : Math.min(r.bottom + 8, window.innerHeight - h - 12);
    return { left: Math.max(12, Math.min(r.left + r.width / 2 - w / 2, window.innerWidth - w - 12)), top, width: w };
  };
  const openCell = (bar: number, cell: number, e: MouseEvent<HTMLElement>) => {
    onOpen(); setTsMenu(null);
    setDraft(bars[bar]?.[cell] ?? { letter: 5, acc: 0, attr: 1 });
    const pos = anchor(e, 360, 470);
    setEdit(o => (o && o.bar === bar && o.cell === cell ? null : { bar, cell, pos }));
  };
  const put = (c: Chord | null) => { if (!edit) return; setBars(b => b.map((bar, i) => i === edit.bar ? bar.map((x, j) => (j === edit.cell ? c : x)) : bar)); setEdit(null); };
  const beat = (i: number) => (ts[1] === 8 ? i % 3 === 0 : true);
  return <div ref={root} data-language-value="" className={cn('chord-track', !active && 'off')} style={style} data-ts={`${ts[0]}/${ts[1]}`} aria-label={t('和弦轨')}>
    <div className="ct-bars">{Array.from({ length: TRACK_BARS }, (_, bar) => <div className="ct-bar" key={bar}>
      <span className="ct-num">{bar + 1}</span>
      <span className="ct-dots" aria-hidden="true">{Array.from({ length: ts[0] }, (_, i) => <i key={i} className={cn(beat(i) && 'strong')} />)}</span>
      <div className="ct-cells" style={{ ['--cells' as string]: n } as CSSProperties}>{Array.from({ length: n }, (_, cell) => {
        const c = bars[bar]?.[cell] ?? null;
        return <Button variant="ghost" type="button" key={cell} disabled={!active} className={cn('ct-cell', !c && 'empty', edit?.bar === bar && edit.cell === cell && 'on')} aria-label={`${t('第')} ${bar + 1} ${t('小节')} ${t('第')} ${cell + 1} ${t('拍')} ${c ? chordName(c) : t('空')}`} onClick={e => openCell(bar, cell, e)}><b>{c ? chordName(c) : '—'}</b></Button>;
      })}</div>
    </div>)}</div>
    <div className="ct-side">
      <span className="ct-cap">BASS</span>
      <i className={cn('ct-led', bass && 'on')} aria-hidden="true" />
      <Button variant="ghost" type="button" className={cn('ct-toggle', bass && 'on')} aria-pressed={bass} aria-label={t(bass ? '关闭贝斯' : '打开贝斯')} onClick={() => onBass(!bass)}><span /></Button>
      <span className="ct-cap small">{bass ? 'ON' : 'OFF'}</span>
      <hr />
      <Button variant="ghost" type="button" className="ct-ts" disabled={!bass} aria-label={`${t('拍号')} ${ts[0]}/${ts[1]}`} aria-expanded={!!tsMenu} onClick={e => { setEdit(null); if (tsMenu) { setTsMenu(null); return; } onOpen(); setTsMenu(anchor(e, 150, 168)); }}>{ts[0]}/{ts[1]}</Button>
    </div>
    {!usable && <span className="ct-note">{t('仅手动挡或未连接时可用')}</span>}
    {tsMenu && createPortal(<div ref={card} data-language-value="" className="float-card hp-panel ct-ts-menu" style={tsMenu} role="dialog" aria-label={t('拍号')}>
      <div className="float-card-head">{t('拍号')}<Button variant="ghost" className="float-close" aria-label={t('关闭拍号选择')} onClick={() => setTsMenu(null)}>×</Button></div>
      <div className="chord-grid g2">{TRACK_TS.map(x => <button type="button" key={`${x[0]}/${x[1]}`} className={cn('chord-opt', x[0] === ts[0] && x[1] === ts[1] && 'on')} onClick={() => { onTs(x); setTsMenu(null); }}>{x[0]}/{x[1]}</button>)}</div>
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
