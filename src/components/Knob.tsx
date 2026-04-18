import { useCallback, useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";

type Props = {
  value: number; // 0-255
  initial: number;
  onChange: (v: number) => void;
  size?: number;
  label: string;
  display: string; // pre-formatted display text
};

const MIN = 0;
const MAX = 255;
const ARC_DEG = 270; // -135deg .. +135deg sweep

export function Knob({ value, initial, onChange, size = 84, label, display }: Props) {
  const [dragging, setDragging] = useState(false);
  const startY = useRef(0);
  const startVal = useRef(0);
  // Refs so the global window listeners always see the latest props without re-binding.
  const valueRef = useRef(value);
  const onChangeRef = useRef(onChange);
  useEffect(() => {
    valueRef.current = value;
  }, [value]);
  useEffect(() => {
    onChangeRef.current = onChange;
  }, [onChange]);

  const clamp = (v: number) => Math.max(MIN, Math.min(MAX, Math.round(v)));

  // Use window-level listeners for the drag, attached on pointerdown and removed on pointerup.
  // This avoids React's pointer-capture + child-SVG re-target quirks that were dropping
  // pointermove events and breaking drag-to-adjust.
  const onPointerDown = useCallback((e: React.PointerEvent) => {
    e.preventDefault();
    startY.current = e.clientY;
    startVal.current = valueRef.current;
    setDragging(true);

    const handleMove = (ev: PointerEvent) => {
      const dy = startY.current - ev.clientY; // up = +
      const sensitivity = ev.shiftKey ? 0.3 : 1.2;
      const next = clamp(startVal.current + dy * sensitivity);
      if (next !== valueRef.current) onChangeRef.current(next);
    };
    const handleUp = () => {
      setDragging(false);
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

  // Prevent passive-wheel browser block by using a non-passive listener.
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

  const pct = (value - MIN) / (MAX - MIN);
  const angle = -ARC_DEG / 2 + pct * ARC_DEG; // degrees from straight up

  // SVG arc path (background + fill)
  const r = size / 2 - 6;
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

  return (
    <div className="flex flex-col items-center gap-1.5 select-none">
      <div
        ref={wrapRef}
        className={cn(
          "relative cursor-ns-resize touch-none",
          dragging && "cursor-grabbing",
        )}
        style={{ width: size, height: size }}
        onPointerDown={onPointerDown}
        onWheel={onWheel}
        onDoubleClick={onDoubleClick}
        title={`${label}\nDrag to adjust • Wheel to step • Shift = fine • Double-click to reset`}
      >
        <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
          {/* background arc */}
          <path
            d={`M ${bx1} ${by1} A ${r} ${r} 0 ${largeArcBg} 1 ${bx2} ${by2}`}
            fill="none"
            stroke="hsl(var(--knob-track))"
            strokeWidth={4}
            strokeLinecap="round"
          />
          {/* fill arc */}
          {pct > 0 && (
            <path
              d={`M ${bx1} ${by1} A ${r} ${r} 0 ${largeArcFill} 1 ${fx2} ${fy2}`}
              fill="none"
              stroke="hsl(var(--knob-glow))"
              strokeWidth={4}
              strokeLinecap="round"
              style={{ filter: "drop-shadow(0 0 4px hsl(var(--knob-glow) / 0.8))" }}
            />
          )}
        </svg>
        {/* knob body */}
        <div
          className="absolute inset-[14%] rounded-full bg-[var(--knob-body)] border border-[var(--knob-rim)]"
          style={{
            boxShadow:
              "inset 0 -4px 8px rgba(0,0,0,0.6), inset 0 4px 6px rgba(255,255,255,0.06), 0 2px 4px rgba(0,0,0,0.5)",
          }}
        >
          {/* Pointer: anchored at the knob center, extends upward.
              translate(-50%, 0) horizontally centers the 2px-wide bar on the
              center point; rotation pivots around that same center point. */}
          <div
            className="absolute left-1/2 top-1/2"
            style={{
              transform: `translate(-50%, 0) rotate(${angle}deg)`,
              transformOrigin: "50% 0%",
              width: 2,
              height: "42%",
            }}
          >
            <div
              className="w-[2px] rounded-full"
              style={{
                position: "absolute",
                left: 0,
                bottom: 0,
                height: "100%",
                background: "hsl(var(--knob-glow))",
                boxShadow: "0 0 6px hsl(var(--knob-glow) / 0.9)",
              }}
            />
          </div>
        </div>
      </div>
      <div className="text-[10px] font-mono text-center text-foreground/90 leading-tight max-w-[110px] break-words">
        {display}
      </div>
    </div>
  );
}
