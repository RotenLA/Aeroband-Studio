import { useEffect, useRef, type CSSProperties } from 'react';
import type { StringPulse } from '@/lib/protocol/stringEvent';

/** Keep the neck warp and physical fret markers in the same drawing coordinates. */
export function neckY(x: number, y: number): number {
  const progress = Math.max(0, Math.min(1, (x - 860) / (1518 - 860)));
  return 541 + (y - 541) * (1 - 0.17 * progress);
}

export function PerformanceGlow({ pulse, connected, style }: { pulse: StringPulse | null; connected: boolean; style: CSSProperties }) {
  const root = useRef<SVGSVGElement>(null);
  const active = useRef(new Map<number, Animation>());
  useEffect(() => {
    if (!connected) {
      active.current.forEach(animation => animation.cancel());
      active.current.clear();
    }
  }, [connected]);
  useEffect(() => {
    const animations = active.current;
    return () => { animations.forEach(animation => animation.cancel()); animations.clear(); };
  }, []);
  useEffect(() => {
    if (!connected || !pulse || !root.current) return;
    const lines = root.current.querySelectorAll<SVGPathElement>('path');
    lines.forEach((line, index) => {
      if (pulse.kind === 'pluck' && index + 1 !== pulse.string) return;
      active.current.get(index)?.cancel();
      if (pulse.kind === 'pluck' && pulse.velocity === 0) return;
      const strength = pulse.kind === 'pluck' ? Math.min(1, pulse.velocity / 127) : 0.5;
      const delay = pulse.kind === 'strum' ? (pulse.action === 1 ? 5 - index : index) * 18 : 0;
      const animation = line.animate([
        { opacity: 0.12 + 0.88 * strength, strokeWidth: 1 + 1.8 * strength },
        { opacity: 0, strokeWidth: 0.8 },
      ], { duration: 360, delay, easing: 'ease-out' });
      active.current.set(index, animation);
      animation.onfinish = () => { if (active.current.get(index) === animation) active.current.delete(index); };
    });
  }, [pulse, connected]);
  return <svg ref={root} data-testid="string-feedback" className="string-feedback" viewBox="128 268 1536 548" style={style} aria-hidden="true">
    {Array.from({ length: 6 }, (_, index) => {
      const y = 578.5 - index * 15;
      return <path key={index} data-string={index + 1} d={`M 398 ${y} L 860 ${y} L 1517 ${neckY(1517, y)}`} />;
    })}
  </svg>;
}