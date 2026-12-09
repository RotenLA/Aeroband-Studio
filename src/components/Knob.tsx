import { useCallback, useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import knobImg from "@/assets/hw/knob.webp";

type Props = {
  value: number; // 0-255
  initial: number;
  onChange: (v: number) => void;
  size?: number;
  label: string;
  display: string; // pre-formatted display text
  format?: (v: number) => string; // live text while dragging
  silk?: string; // printed label colour on hardware faces
};

const MIN = 0;
const MAX = 255;
const ARC_DEG = 270; // -135deg .. +135deg sweep

export function Knob({ value, initial, onChange, size = 76, label, display, format, silk }: Props) {
  const [dragging, setDragging] = useState(false);
  const [hovered, setHovered] = useState(false);
  // While dragging, only the UI moves; the value is committed (sent) on release.
  const [dragVal, setDragVal] = useState<number | null>(null);
  const dragValRef = useRef<number | null>(null);
  const startY = useRef(0);
  const startVal = useRef(0);
  const valueRef = useRef(value);
  const onChangeRef = useRef(onChange);
  useEffect(() => {
    valueRef.current = value;
  }, [value]);
  useEffect(() => {
    onChangeRef.current = onChange;
  }, [onChange]);

  const clamp = (v: number) => Math.max(MIN, Math.min(MAX, Math.round(v)));

  const onPointerDown = useCallback((e: React.PointerEvent) => {
    e.preventDefault();
    startY.current = e.clientY;
    startVal.current = valueRef.current;
    setDragging(true);

    const handleMove = (ev: PointerEvent) => {
      const dy = startY.current - ev.clientY;
      const sensitivity = ev.shiftKey ? 0.3 : 1.2;
      const next = clamp(startVal.current + dy * sensitivity);
      dragValRef.current = next;
      setDragVal(next);
    };
    const handleUp = () => {
      setDragging(false);
      const final = dragValRef.current;
      dragValRef.current = null;
      setDragVal(null);
      if (final !== null && final !== valueRef.current) onChangeRef.current(final);
      window.removeEventListener("pointermove", handleMove);
      window.removeEventListener("pointerup", handleUp);
      window.removeEventListener("pointercancel", handleUp);
    };
    window.addEventListener("pointermove", handleMove);
    window.addEventListener("pointerup", handleUp);
    window.addEventListener("pointercancel", handleUp);
  }, []);

  const onWheel = useCallback(
    (e: React.WheelEvent) => {
      e.preventDefault();
      const step = e.shiftKey ? 1 : 4;
      const next = clamp(value + (e.deltaY < 0 ? step : -step));
      if (next !== value) onChange(next);
    },
    [onChange, value],
  );

  const wrapRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const handler = (ev: WheelEvent) => {
      ev.preventDefault();
    };
    el.addEventListener("wheel", handler, { passive: false });
    return () => el.removeEventListener("wheel", handler);
  }, []);

  const onDoubleClick = useCallback(() => onChange(initial), [initial, onChange]);

  const shown = dragVal ?? value;
  const text = dragVal !== null && format ? format(dragVal) : display;
  const pct = (shown - MIN) / (MAX - MIN);
  const angle = -ARC_DEG / 2 + pct * ARC_DEG;

  // Geometry — thin ring stroke 3px
  const stroke = 3;
  const r = size / 2 - stroke - 9;
  const cx = size / 2;
  const cy = size / 2;
  const startA = (-ARC_DEG / 2 - 90) * (Math.PI / 180);
  const fillEndA = (-ARC_DEG / 2 + pct * ARC_DEG - 90) * (Math.PI / 180);

  const polar = (a: number) => [cx + r * Math.cos(a), cy + r * Math.sin(a)] as const;
  const [bx1, by1] = polar(startA);
  const [fx2, fy2] = polar(fillEndA);
  const largeArcFill = pct * ARC_DEG > 180 ? 1 : 0;

  const showScale = hovered || dragging;

  return (
    <div className="hw-knob flex flex-col items-center gap-1 select-none group" style={{ width: Math.max(size + 22, 64) }}>
      <div
        className="font-mono font-semibold text-foreground/85 text-center leading-tight whitespace-nowrap overflow-hidden text-ellipsis w-full"
        style={{ fontSize: Math.round(size / 7.5) - (label.length > 12 ? 2 : 0), color: silk, letterSpacing: ".04em", textTransform: "uppercase" }}
        title={label}
      >
        {label}
      </div>
      <div
        ref={wrapRef}
        className={cn(
          "relative cursor-ns-resize touch-none transition-transform",
          dragging && "cursor-grabbing scale-[1.04]",
        )}
        style={{ width: size, height: size }}
        onPointerDown={onPointerDown}
        onWheel={onWheel}
        onDoubleClick={onDoubleClick}
        onMouseEnter={() => setHovered(true)}
        onMouseLeave={() => setHovered(false)}
        title={`${label}\nDrag • Wheel • Shift = fine • Double-click = reset`}
      >
        <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="absolute inset-0 overflow-visible" aria-hidden="true">
          {Array.from({ length: 11 }, (_, t) => {
            const a = (-ARC_DEG / 2 + (t / 10) * ARC_DEG - 90) * (Math.PI / 180);
            const major = t % 5 === 0;
            const r1 = r - (major ? 5 : 3);
            return (
              <g key={t}>
                <line x1={cx + r1 * Math.cos(a)} y1={cy + r1 * Math.sin(a)} x2={cx + (r + 1) * Math.cos(a)} y2={cy + (r + 1) * Math.sin(a)} stroke="var(--knob-scale, #e8e2cf)" strokeOpacity={major ? 0.95 : 0.6} strokeWidth={major ? 1.6 : 1} />
                {size >= 70 && (
                  <text x={cx + (r + 8) * Math.cos(a)} y={cy + (r + 8) * Math.sin(a)} fill="var(--knob-scale, #e8e2cf)" fontSize={7} textAnchor="middle" dominantBaseline="central" opacity={0.85}>{t}</text>
                )}
              </g>
            );
          })}
          {pct > 0 && (
            <path d={`M ${bx1} ${by1} A ${r} ${r} 0 ${largeArcFill} 1 ${fx2} ${fy2}`} fill="none" stroke="hsl(var(--knob-glow))" strokeOpacity={dragging || showScale ? 0.9 : 0.45} strokeWidth={1.5} strokeLinecap="round" />
          )}
        </svg>
        <div className="absolute inset-[17%] rounded-full" style={{ boxShadow: "0 6px 10px rgba(0,0,0,.65), 0 2px 3px rgba(0,0,0,.6)" }}>
          <img src={knobImg} alt="" draggable={false} className="w-full h-full pointer-events-none" style={{ transform: `rotate(${angle}deg)` }} />
          <div className="absolute inset-0 rounded-full pointer-events-none" style={{ background: "radial-gradient(circle at 32% 22%, rgba(255,255,255,.18), transparent 45%)" }} />
        </div>
      </div>
      <div
        className={cn(
          "text-[10px] font-mono text-center leading-tight whitespace-nowrap overflow-hidden text-ellipsis w-full tabular-nums",
          "hw-knob-value",
          dragging && "is-dragging",
        )}
        title={text}
      >
        {text}
      </div>
    </div>
  );
}
