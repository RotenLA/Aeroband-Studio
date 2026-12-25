import { useEffect, useRef, type CSSProperties } from 'react';
import type { StringPulse } from '@/lib/protocol/stringEvent';

/** Keep the neck warp and physical fret markers in the same drawing coordinates. */
export function neckY(x: number, y: number): number {
  const progress = Math.max(0, Math.min(1, (x - 860) / (1518 - 860)));
  return 541 + (y - 541) * (1 - 0.17 * progress);
}

/** Firmware velocity 1..127 maps linearly to 0.5..3 seconds. */
export function stringFadeMs(velocity: number): number {
  return 500 + (Math.max(1, Math.min(127, velocity)) - 1) * 2500 / 126;
}

// Fixed endpoints and a small middle-only wave, in the original line-art pixels.
function stringPath(y: number, amplitude = 0): string {
  return Array.from({ length: 25 }, (_, step) => {
    const t = step / 24;
    const offset = amplitude * Math.sin(Math.PI * t) * Math.sin(4 * Math.PI * t);
    return `${step ? 'L' : 'M'} ${398 + 343 * t} ${y + offset}`;
  }).join(' ');
}

export function PerformanceGlow({ pulse, connected, style }: { pulse: StringPulse | null; connected: boolean; style: CSSProperties }) {
  const root = useRef<SVGSVGElement>(null);
  const active = useRef(new Map<number, Animation>());
  useEffect(() => {
    if (!connected) {
      active.current.forEach(animation => animation.cancel());
      active.current.clear();
      root.current?.querySelectorAll<SVGAnimationElement>('animate').forEach(wave => wave.endElement());
    }
  }, [connected]);
  useEffect(() => {
    const animations = active.current;
    return () => { animations.forEach(animation => animation.cancel()); animations.clear(); root.current?.querySelectorAll<SVGAnimationElement>('animate').forEach(wave => wave.endElement()); };
  }, []);
  useEffect(() => {
    if (!connected || !pulse || !root.current) return;
    const lines = root.current.querySelectorAll<SVGPathElement>('path');
    lines.forEach((line, index) => {
      if (pulse.kind === 'pluck' && index + 1 !== pulse.string) return;
      active.current.get(index)?.cancel();
      const wave = line.querySelector<SVGAnimationElement>('animate');
      wave?.endElement();
      if (pulse.kind === 'pluck' && pulse.velocity === 0) return;
      const strength = pulse.kind === 'pluck' ? Math.min(1, pulse.velocity / 127) : 0.5;
      const duration = pulse.kind === 'pluck' ? stringFadeMs(pulse.velocity) : 360;
      const delay = pulse.kind === 'strum' ? (pulse.action === 1 ? 5 - index : index) * 18 : 0;
      if (wave && !window.matchMedia('(prefers-reduced-motion: reduce)').matches && !document.documentElement.classList.contains('render-lite')) {
        const y = 578.5 - index * 15;
        const amplitude = 0.6 + 2.2 * strength;
        const frames = Math.ceil(duration / 60);
        wave.setAttribute('dur', `${duration / 1000}s`);
        wave.setAttribute('values', Array.from({ length: frames + 1 }, (_, frame) => {
          const decay = (1 - frame / frames) ** 2;
          const scale = frame === 0 || frame === frames ? 0 : (frame % 2 ? 1 : -1) * decay;
          return stringPath(y, amplitude * scale);
        }).join(';'));
        wave.beginElementAt(delay / 1000);
      }
      const animation = line.animate([
        { opacity: 0.12 + 0.88 * strength, strokeWidth: 1 + 1.8 * strength },
        { opacity: 0, strokeWidth: 0.8 },
      ], { duration, delay, easing: 'ease-out' });
      active.current.set(index, animation);
      animation.onfinish = () => { if (active.current.get(index) === animation) active.current.delete(index); };
    });
  }, [pulse, connected]);
  return <svg ref={root} data-testid="string-feedback" className="string-feedback" viewBox="128 268 1536 548" style={style} aria-hidden="true">
    {Array.from({ length: 6 }, (_, index) => {
      const y = 578.5 - index * 15;
      return <path key={index} data-string={index + 1} d={stringPath(y)}><animate attributeName="d" dur="0.36s" begin="indefinite" fill="remove" /></path>;
    })}
  </svg>;
}