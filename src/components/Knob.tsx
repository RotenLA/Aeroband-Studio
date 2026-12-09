import { useCallback, useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";

type Props = {
  value: number; // 0-255
  initial: number;
  onChange: (v: number) => void;
  size?: number;
  label: string;
  display: string; // pre-formatted display text
  format?: (v: number) => string; // live text while dragging
};

const MIN = 0;
const MAX = 255;
const ARC_DEG = 270; // -135deg .. +135deg sweep

export function Knob({ value, initial, onChange, size = 76, label, display, format }: Props) {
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
  const r = size / 2 - stroke - 2;
  const cx = size / 2;
  const cy = size / 2;
  const startA = (-ARC_DEG / 2 - 90) * (Math.PI / 180);
  const endA = (-ARC_DEG / 2 + ARC_DEG - 90) * (Math.PI / 180);
  const fillEndA = (-ARC_DEG / 2 + pct * ARC_DEG - 90) * (Math.PI / 180);

  const polar = (a: number) => [cx + r * Math.cos(a), cy + r * Math.sin(a)] as const;
  const [bx1, by1] = polar(startA);
  const [bx2, by2] = polar(endA);
  const [fx2, fy2] = polar(fillEndA);
  const largeArcBg = ARC_DEG > 180 ? 1 : 0;
  const largeArcFill = pct * ARC_DEG > 180 ? 1 : 0;

  const showScale = hovered || dragging;

  return (
    <div className="flex flex-col items-center gap-1 select-none group w-[104px]">
      <div
        className="font-mono font-semibold text-foreground/85 text-center leading-tight whitespace-nowrap overflow-hidden text-ellipsis w-full"
        style={{ fontSize: label.length > 12 ? 9 : 10 }}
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
        <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
          {/* background thin ring */}
          <path
            d={`M ${bx1} ${by1} A ${r} ${r} 0 ${largeArcBg} 1 ${bx2} ${by2}`}
            fill="none"
            stroke="hsl(var(--knob-track))"
            strokeWidth={stroke}
            strokeLinecap="round"
          />
          {/* glow halo when hot */}
          {pct > 0 && (
            <path
              d={`M ${bx1} ${by1} A ${r} ${r} 0 ${largeArcFill} 1 ${fx2} ${fy2}`}
              fill="none"
              stroke="hsl(var(--knob-glow))"
              strokeWidth={stroke}
              strokeLinecap="round"
              style={{
                filter: dragging
                  ? "drop-shadow(0 0 6px hsl(var(--knob-glow) / 0.95))"
                  : "drop-shadow(0 0 3px hsl(var(--knob-glow) / 0.7))",
              }}
            />
          )}
          {/* min/max ticks on hover */}
          {showScale && (
            <>
              {[0, 0.25, 0.5, 0.75, 1].map((t) => {
                const a = (-ARC_DEG / 2 + t * ARC_DEG - 90) * (Math.PI / 180);
                const r1 = r + 3;
                const r2 = r + 6;
                const x1 = cx + r1 * Math.cos(a);
                const y1 = cy + r1 * Math.sin(a);
                const x2 = cx + r2 * Math.cos(a);
                const y2 = cy + r2 * Math.sin(a);
                return (
                  <line
                    key={t}
                    x1={x1}
                    y1={y1}
                    x2={x2}
                    y2={y2}
                    stroke="hsl(var(--knob-glow) / 0.55)"
                    strokeWidth={1}
                  />
                );
              })}
            </>
          )}
        </svg>
        {/* knob body — flat with subtle gradient */}
        <div
          className="absolute inset-[15%] rounded-full"
          style={{
            background:
              "radial-gradient(circle at 30% 25%, oklch(0.30 0.018 275), oklch(0.18 0.014 270) 70%)",
            border: "1px solid var(--knob-rim)",
            boxShadow:
              "inset 0 -3px 6px rgba(0,0,0,0.55), inset 0 3px 6px rgba(255,255,255,0.05), 0 1px 3px rgba(0,0,0,0.5)",
          }}
        >
          {/* pointer */}
          <div
            className="absolute left-1/2 top-1/2"
            style={{
              width: 2,
              height: "40%",
              transform: `translate(-50%, -100%) rotate(${angle}deg)`,
              transformOrigin: "50% 100%",
            }}
          >
            <div
              className="w-[2px] h-full rounded-full"
              style={{
                background: "hsl(var(--knob-glow))",
                boxShadow: "0 0 6px hsl(var(--knob-glow) / 0.9)",
              }}
            />
          </div>
        </div>
      </div>
      <div
        className={cn(
          "text-[10px] font-mono text-center leading-tight whitespace-nowrap overflow-hidden text-ellipsis w-full tabular-nums",
          dragging ? "text-[hsl(var(--knob-glow))]" : "text-muted-foreground",
        )}
        title={text}
      >
        {text}
      </div>
    </div>
  );
}
