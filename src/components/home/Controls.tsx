import { useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

export function Seg<T extends string | number>({ items, value, onChange, label }: { items: readonly { v: T; t: string }[]; value: T; onChange: (v: T) => void; label: string }) {
  return <div className="hp-seg" role="radiogroup" aria-label={label}>{items.map(i =>
    <Button variant="ghost" key={String(i.v)} type="button" role="radio" aria-checked={i.v === value} className={cn(i.v === value && 'on')} onClick={() => onChange(i.v)}>{i.t}</Button>)}</div>;
}
export function Toggle({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label: string }) {
  return <Button variant="ghost" type="button" role="switch" aria-checked={on} aria-label={label} className={cn('hp-toggle', on && 'on')} onClick={() => onChange(!on)}><i /></Button>;
}
export function Slider({ min, max, value, onCommit, onDraft, label, disabled = false }: { min: number; max: number; value: number; onCommit: (v: number) => void; onDraft?: (v: number | null) => void; label: string; disabled?: boolean }) {
  const [draft, setDraft] = useState<number | null>(null);
  const pending = useRef<number | null>(null);
  const shown = draft ?? value;
  const commit = () => {
    const next = pending.current;
    pending.current = null;
    if (next !== null) onCommit(next);
    setDraft(null); onDraft?.(null);
  };
  return <input className="hp-range" type="range" disabled={disabled} aria-label={label} min={min} max={max} value={shown}
    style={{ ['--fill' as string]: `${((shown - min) / (max - min)) * 100}%` }}
    onPointerDown={e => e.currentTarget.setPointerCapture(e.pointerId)}
    onChange={e => { pending.current = +e.target.value; setDraft(pending.current); onDraft?.(pending.current); }}
    onPointerUp={commit} onKeyUp={commit} onBlur={commit}
    onPointerCancel={() => { pending.current = null; setDraft(null); onDraft?.(null); }} />;
}