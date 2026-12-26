import { useRef, useState } from 'react';
import { cn } from '@/lib/utils';

/** A number without spinner arrows: drag up or down (sent on release) or double-click and type (sent on Enter). */
export function DragNumber({ label, value, min, max, onCommit, hint }: { label: string; value: number; min: number; max: number; onCommit: (v: number) => void; hint: string }) {
  const [drag, setDrag] = useState<number | null>(null);
  const [text, setText] = useState<string | null>(null);
  const start = useRef<{ y: number; value: number } | null>(null);
  const clamp = (v: number) => Math.max(min, Math.min(max, Math.round(v)));
  const commit = (v: number) => { if (v !== value) onCommit(v); };
  const typed = () => { const n = Number(text); if (text !== null && text.trim() && Number.isFinite(n)) commit(clamp(n)); setText(null); };
  if (text !== null) return <input className="crt-bpm" type="text" inputMode="numeric" aria-label={label} autoFocus value={text}
    onFocus={e => e.target.select()} onChange={e => setText(e.target.value.replace(/\D/g, '').slice(0, 3))} onBlur={typed}
    onKeyDown={e => { if (e.key === 'Enter') typed(); else if (e.key === 'Escape') setText(null); }} />;
  return <div className={cn('crt-bpm crt-drag', drag !== null && 'on')} role="spinbutton" tabIndex={0} aria-label={label} aria-valuenow={drag ?? value} aria-valuemin={min} aria-valuemax={max} title={hint}
    onPointerDown={e => { if (e.button !== 0) return; e.preventDefault(); start.current = { y: e.clientY, value }; e.currentTarget.setPointerCapture(e.pointerId); }}
    onPointerMove={e => { const s = start.current; if (!s) return; const delta = Math.round((s.y - e.clientY) / 2); if (delta || drag !== null) setDrag(clamp(s.value + delta)); }}
    onPointerUp={() => { start.current = null; if (drag !== null) commit(drag); setDrag(null); }}
    onPointerCancel={() => { start.current = null; setDrag(null); }}
    onDoubleClick={() => setText(String(value))} onKeyDown={e => { if (e.key === 'Enter') setText(String(value)); }}>{drag ?? value}</div>;
}
