import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from 'react';
import { createPortal } from 'react-dom';
import { Button } from '@/components/ui/button';
import { useLanguage } from '@/components/LanguageProvider';
import { cn } from '@/lib/utils';
import { ARP_CODE, FRET_LANES, FRET_VEL, FRET_VELOCITY, STRING_NOTES, arpStep, clampFretVel, fretMuteAt, fretStepAt, normalizeFretStep, nudgeFretStep, type Cell, type FretStep } from '@/lib/creation';

export type AuditionChord = { name: string; strings: boolean[] };
type Props = {
  cell: Cell; total: number; spb: number; beat: number; bar: number; playStep: number | null;
  /** Sixteenth steps per grid cell (1 = 1/16, 2 = 1/8, 4 = 1/4); a coarser grid shows fewer cells and keeps every note. */
  res: number;
  chords: readonly AuditionChord[]; chord: number;
  onBar: (bar: number) => void; onChord: (index: number) => void; onStep: (step: number, value: FretStep | null) => void; onMute: (from: number, count: number, on: boolean) => void;
};
const SHORT = new Map(FRET_LANES.map(l => [l.note, l.short]));
/** Digit keys pick the string of that number. */
const KEY_STRING: Readonly<Record<string, number>> = { '1': 12, '2': 11, '3': 9, '4': 7, '5': 5, '6': 4 };
const ALL_STRINGS = [true, true, true, true, true, true];

/** Technique grid of a FRET part: one row per bar, one technique per sixteenth, a mute bar under every step. */
export function FretEditor({ cell, total, spb, beat, bar, playStep, res, chords, chord, onBar, onChord, onStep, onMute }: Props) {
  const { t } = useLanguage();
  const root = useRef<HTMLDivElement>(null);
  const popRef = useRef<HTMLDivElement>(null);
  const [sel, setSel] = useState(-1);
  const [pop, setPop] = useState<{ step: number; left: number; top: number; bottom: number } | null>(null);
  const [host, setHost] = useState<HTMLElement | null>(null);
  const drag = useRef<{ step: number; y: number; from: FretStep; moved: boolean } | null>(null);
  const chordStrings = chords[chord]?.strings ?? ALL_STRINGS;
  const bars = Math.max(1, Math.ceil(total / spb));
  useEffect(() => { setHost(root.current?.closest<HTMLElement>('.crt-window') ?? null); }, []);
  useEffect(() => { if (sel >= total) setSel(-1); if (pop && pop.step >= total) setPop(null); }, [total]); // eslint-disable-line react-hooks/exhaustive-deps

  const openPop = (step: number, anchor: Element) => {
    const win = root.current?.closest('.crt-window')?.getBoundingClientRect(), a = anchor.getBoundingClientRect();
    if (win) setPop({ step, left: a.left + a.width / 2 - win.left, top: a.bottom - win.top + 8, bottom: a.top - win.top - 8 });
  };
  // Keep the card inside the window: centre it under the step, flip above when there is no room below.
  useLayoutEffect(() => {
    const el = popRef.current, box = host?.getBoundingClientRect();
    if (!el || !pop || !box) return;
    const w = el.offsetWidth, h = el.offsetHeight;
    el.style.left = `${Math.max(8, Math.min(box.width - w - 8, pop.left - w / 2))}px`;
    el.style.top = `${pop.top + h <= box.height - 8 ? pop.top : Math.max(8, Math.min(box.height - h - 8, pop.bottom - h))}px`;
  });
  useEffect(() => {
    if (!pop) return;
    const down = (e: PointerEvent) => { if (!(e.target instanceof Node) || !popRef.current?.contains(e.target)) setPop(null); };
    document.addEventListener('pointerdown', down, true);
    return () => document.removeEventListener('pointerdown', down, true);
  }, [pop]);

  // Keyboard entry: a selected step takes strings 1–6, D/U strums, M hits; Shift adds the damped variants or toggles an arpeggio string.
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const target = e.target;
      if (target instanceof HTMLInputElement || target instanceof HTMLSelectElement || target instanceof HTMLTextAreaElement) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === 'Escape') { setPop(null); return; }
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); setSel(s => s < 0 ? 0 : Math.max(0, Math.min(total - 1, s + (e.key === 'ArrowLeft' ? -res : res)))); return; }
      if (sel < 0 || sel >= total) return;
      const cur = fretStepAt(cell, sel), vel = cur?.vel ?? FRET_VELOCITY;
      const digit = /^(?:Digit|Numpad)([1-6])$/.exec(e.code)?.[1], letter = e.code.replace(/^Key/, '');
      if (digit && e.shiftKey) {
        e.preventDefault();
        const k = 6 - Number(digit);
        if (cur?.note === ARP_CODE) { const arp = [...(cur.arp ?? [])]; arp[k] = arp[k] ? 0 : Math.max(...arp, 0) || vel; if (!arp.some(Boolean)) arp[k] = vel; onStep(sel, { ...cur, arp }); }
        else onStep(sel, arpStep(vel, STRING_NOTES.map((_, i) => i === k)));
        return;
      }
      const note = digit ? KEY_STRING[digit] : letter === 'D' ? (e.shiftKey ? 1 : 0) : letter === 'U' ? (e.shiftKey ? 3 : 2) : letter === 'M' ? (e.shiftKey ? 6 : 8) : undefined;
      if (note !== undefined) { e.preventDefault(); setPop(null); onStep(sel, { note, vel: cur && cur.note !== ARP_CODE ? cur.vel : FRET_VELOCITY }); setSel(Math.min(total - 1, sel + res)); return; }
      if (e.key === 'Backspace' || e.key === 'Delete') { e.preventDefault(); setPop(null); onStep(sel, null); }
    };
    document.addEventListener('keydown', key);
    return () => document.removeEventListener('keydown', key);
  });

  const down = (e: ReactPointerEvent<HTMLButtonElement>, step: number) => {
    if (e.button !== 0) return;
    setSel(step); onBar(Math.floor(step / spb));
    const cur = fretStepAt(cell, step);
    if (!cur) { openPop(step, e.currentTarget); return; }
    drag.current = { step, y: e.clientY, from: cur, moved: false };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const move = (e: ReactPointerEvent<HTMLButtonElement>) => {
    const d = drag.current;
    if (!d) return;
    const delta = Math.round((d.y - e.clientY) / 2);
    if (!d.moved && Math.abs(delta) < 2) return;
    d.moved = true;
    onStep(d.step, nudgeFretStep(d.from, delta));
  };

  const popStep = pop ? fretStepAt(cell, pop.step) : null;
  const setArp = (arp: number[], up = popStep?.up) => { if (pop && popStep) onStep(pop.step, normalizeFretStep({ note: ARP_CODE, vel: popStep.vel, arp, up: !!up })); };
  const techs = pop && <div className="crt-pop-grid">
    {[{ note: -1, name: '空' }, ...FRET_LANES.map(l => ({ note: l.note, name: l.short })), { note: ARP_CODE, name: '琶音' }].map(x => <Button key={x.note} variant="ghost" type="button" className={cn('pick-tile', (popStep ? popStep.note : -1) === x.note && 'on')}
      onClick={() => {
        const vel = popStep?.vel ?? FRET_VELOCITY;
        if (x.note === ARP_CODE) { if (popStep?.note !== ARP_CODE) onStep(pop.step, arpStep(vel, chordStrings)); return; }
        onStep(pop.step, x.note < 0 ? null : { note: x.note, vel }); setPop(null);
      }}>{t(x.name)}</Button>)}
  </div>;
  const card = pop && host && createPortal(<div ref={popRef} className={cn('crt-pop', popStep?.note === ARP_CODE && 'arp')} role="dialog" aria-label={t('选择技巧')} style={{ left: pop.left, top: pop.top }} onContextMenu={e => e.preventDefault()}>
    <div className="crt-pop-head">{popStep?.note === ARP_CODE ? `${t('第')} ${pop.step + 1} ${t('步')} · ${t('琶音：选择要拨的弦和每根弦的力度')}` : `${t('第')} ${pop.step + 1} ${t('步')} · ${t('选择技巧')}`}</div>
    {techs}
    {popStep && popStep.note !== ARP_CODE && <label className="crt-pop-vel"><span>{t('力度')}</span>
      <input type="range" aria-label={t('力度')} min={FRET_VEL.min} max={FRET_VEL.max} value={popStep.vel} onChange={e => onStep(pop.step, { note: popStep.note, vel: Number(e.target.value) })} /><b>{popStep.vel}</b></label>}
    {popStep?.note === ARP_CODE && (() => { const arp = popStep.arp ?? [], base = Math.max(...arp, 0) || popStep.vel; return <>
      <div className="crt-pop-row">{[{ up: false, name: '↓ 6弦→1弦' }, { up: true, name: '↑ 1弦→6弦' }].map(d => <Button key={d.name} variant="ghost" type="button" className={cn('pick-tile', !!popStep.up === d.up && 'on')} onClick={() => setArp(arp, d.up)}>{t(d.name)}</Button>)}</div>
      <div className="crt-pop-row">{[{ name: '跟随和弦', mask: chordStrings }, { name: '全部6根', mask: ALL_STRINGS }, { name: '低音4根', mask: [true, true, true, true, false, false] }, { name: '高音4根', mask: [false, false, true, true, true, true] }]
        .map(p => <Button key={p.name} variant="ghost" type="button" className="pick-tile" onClick={() => setArp(arp.map((v, k) => p.mask[k] ? v || base : 0))}>{t(p.name)}</Button>)}</div>
      {arp.map((v, k) => <div key={k} className={cn('crt-pop-string', !v && 'off')}>
        <label><input type="checkbox" checked={v > 0} onChange={e => { const next = [...arp]; next[k] = e.target.checked ? base : 0; setArp(next); }} />{`${6 - k} ${t('弦')}`}</label>
        <input type="range" aria-label={`${6 - k} ${t('弦')} ${t('力度')}`} min={FRET_VEL.min} max={FRET_VEL.max} value={v || base} onChange={e => { const next = [...arp]; next[k] = clampFretVel(Number(e.target.value)); setArp(next); }} /><b>{v || '—'}</b>
      </div>)}
    </>; })()}
  </div>, host);

  return <div className="crt-fret" ref={root}>
    <div className="crt-fret-chords"><span>{t('试听和弦')}</span>
      {chords.map((c, i) => <Button key={i} variant="ghost" type="button" aria-pressed={i === chord} className={cn('crt-chord', i === chord && 'on')} onClick={() => onChord(i)}><b>{i + 1}</b><span data-language-value="">{c.name}</span></Button>)}</div>
    {Array.from({ length: bars }, (_, b) => { const n = Math.min(spb, total - b * spb);
      const slots = Array.from({ length: Math.ceil(n / res) }, (_, k) => {
        const from = b * spb + k * res, size = Math.min(res, n - k * res), range = Array.from({ length: size }, (_, j) => from + j);
        const used = range.filter(j => fretStepAt(cell, j));
        return { pos: k * res, from, size, at: used[0] ?? from, used: used.length, muted: range.some(j => fretMuteAt(cell, j)) };
      });
      return <div key={b} className={cn('crt-fret-row', b === bar && 'on')} style={{ ['--steps' as string]: Math.ceil(spb / res) } as CSSProperties}>
        <Button variant="ghost" type="button" className="crt-fret-no" aria-label={`${t('第')} ${b + 1} ${t('小节')}`} onClick={() => onBar(b)}>{n < spb ? '½' : b + 1}</Button>
        {slots.map((slot, k) => { const i = slot.at, x = fretStepAt(cell, i), onBeat = slot.pos % beat === 0, inside = (step: number) => step >= slot.from && step < slot.from + slot.size;
          // A note between the grid lines of a coarser view is still shown, and marked.
          const hidden = slot.used > 1 || (slot.used === 1 && i !== slot.from);
          return <div key={slot.pos} className={cn('crt-slot', onBeat && slot.pos > 0 && 'beat')}>
            <small className="crt-slot-no">{onBeat ? `${b + 1}.${slot.pos / beat + 1}` : ''}</small>
            <Button variant="ghost" type="button" aria-pressed={!!x} aria-label={`${t('第')} ${slot.from + 1} ${t('步')}`} title={t(x ? '左键上下拖动调力度，右键更换' : '左键选择技巧')}
              className={cn('crt-tech', onBeat && 'down', x && 'has', x?.note === ARP_CODE && 'arp', inside(sel) && 'cur', playStep !== null && inside(playStep) && 'now', hidden && 'more')}
              style={x ? { ['--v' as string]: (x.vel - FRET_VEL.min) / (FRET_VEL.max - FRET_VEL.min) } as CSSProperties : undefined}
              onPointerDown={e => down(e, i)} onPointerMove={move} onPointerUp={() => { drag.current = null; }} onPointerCancel={() => { drag.current = null; }}
              onContextMenu={e => { e.preventDefault(); if (!x) return; setSel(i); onBar(b); openPop(i, e.currentTarget); }}>
              {x ? x.note === ARP_CODE ? <><b>{`${t('琶音')}${x.up ? '↑' : '↓'}`}</b><small>{`${(x.arp ?? []).filter(Boolean).length} ${t('弦')}`}</small></> : <><b>{t(SHORT.get(x.note) ?? String(x.note))}</b><small>{x.vel}</small></> : '·'}
            </Button>
            <Button variant="ghost" type="button" aria-pressed={slot.muted} aria-label={`${t('闷音')} ${t('第')} ${slot.from + 1} ${t('步')}`} title={t('闷音')}
              className={cn('crt-mute', slot.muted && 'on', slot.muted && k > 0 && slots[k - 1]?.muted && 'jl', slot.muted && slots[k + 1]?.muted && 'jr')} onClick={() => onMute(slot.from, slot.size, !slot.muted)} />
          </div>; })}
      </div>; })}
    {card}
  </div>;
}
