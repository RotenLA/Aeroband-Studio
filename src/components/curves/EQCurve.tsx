// Read-only EQ frequency response visualizer.
// Reconstructs an approximate magnitude curve from the raw 0-255 knob values
// using the same mapping logic as src/config/effects.ts EQ_KNOBS.

import { useMemo } from "react";

type Props = {
  values: number[]; // 13 knobs, see EQ_KNOBS order
  height?: number;
};

const F_MIN = 20;
const F_MAX = 20000;
const N = 240;

function lerp(min: number, max: number, raw: number) {
  return min + (max - min) * (raw / 255);
}

// Simple shelf/bell magnitude approximations (in dB).
// Not a real biquad — just visually informative.
function shelfLow(f: number, fc: number, gainDb: number) {
  // smooth step from gainDb (low) to 0 (high) around fc
  const t = 1 / (1 + Math.pow(f / fc, 2));
  return gainDb * t;
}
function shelfHigh(f: number, fc: number, gainDb: number) {
  const t = 1 / (1 + Math.pow(fc / f, 2));
  return gainDb * t;
}
function bell(f: number, fc: number, gainDb: number, q: number) {
  // gaussian-ish bell in log frequency
  const x = Math.log2(f / fc);
  const sigma = 1 / Math.max(0.2, q);
  return gainDb * Math.exp(-(x * x) / (2 * sigma * sigma));
}
function lowCut(f: number, fc: number, slopeDbOct: number) {
  if (f >= fc) return 0;
  return -slopeDbOct * Math.log2(fc / f);
}
function hiCut(f: number, fc: number, slopeDbOct: number) {
  if (f <= fc) return 0;
  return -slopeDbOct * Math.log2(f / fc);
}

function rollOffDb(raw: number) {
  return raw < 85 ? 6 : raw < 170 ? 12 : 24;
}

export function EQCurve({ values, height = 120 }: Props) {
  const points = useMemo(() => {
    if (!values || values.length < 13) return [];
    const lowType = values[0]; // <128 lowCut, else lowShelf
    const lowRoll = rollOffDb(values[1]);
    const lowCutFc = lerp(60, 220, values[2]);
    const lowShelfGain = lerp(-12, 12, values[3]);
    const lowShelfFc = lerp(60, 220, values[4]);
    const midQ = lerp(0.1, 2, values[5]);
    const midGain = lerp(-12, 12, values[6]);
    const midFc = lerp(220, 8000, values[7]);
    const hiType = values[8];
    const hiRoll = rollOffDb(values[9]);
    const hiCutFc = lerp(6000, 12000, values[10]);
    const hiShelfGain = lerp(-12, 12, values[11]);
    const hiShelfFc = lerp(6000, 12000, values[12]);

    const out: { f: number; db: number }[] = [];
    for (let i = 0; i < N; i++) {
      const t = i / (N - 1);
      const f = F_MIN * Math.pow(F_MAX / F_MIN, t);
      let db = 0;
      if (lowType < 128) db += lowCut(f, lowCutFc, lowRoll);
      else db += shelfLow(f, lowShelfFc, lowShelfGain);
      db += bell(f, midFc, midGain, midQ);
      if (hiType < 128) db += hiCut(f, hiCutFc, hiRoll);
      else db += shelfHigh(f, hiShelfFc, hiShelfGain);
      out.push({ f, db });
    }
    return out;
  }, [values]);

  if (points.length === 0) return null;
  return <CurveSVG points={points} height={height} dbRange={18} />;
}

/* ---------- shared SVG renderer ---------- */
type Pt = { f: number; db: number };
function CurveSVG({ points, height, dbRange }: { points: Pt[]; height: number; dbRange: number }) {
  const W = 600;
  const H = height;
  const padL = 28;
  const padR = 8;
  const padT = 8;
  const padB = 18;
  const innerW = W - padL - padR;
  const innerH = H - padT - padB;

  const xOf = (f: number) => padL + (Math.log10(f / F_MIN) / Math.log10(F_MAX / F_MIN)) * innerW;
  const yOf = (db: number) => padT + innerH * (0.5 - db / (dbRange * 2));

  const path = points
    .map((p, i) => `${i === 0 ? "M" : "L"}${xOf(p.f).toFixed(1)},${yOf(p.db).toFixed(1)}`)
    .join(" ");
  const areaPath = `${path} L${xOf(points[points.length - 1].f).toFixed(1)},${yOf(0).toFixed(1)} L${xOf(points[0].f).toFixed(1)},${yOf(0).toFixed(1)} Z`;

  const fGrid = [50, 100, 200, 500, 1000, 2000, 5000, 10000];
  const dbGrid = [-12, -6, 0, 6, 12];

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-full block" preserveAspectRatio="none">
      <defs>
        <linearGradient id="eq-fill" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="hsl(var(--knob-glow))" stopOpacity="0.45" />
          <stop offset="100%" stopColor="hsl(var(--knob-glow))" stopOpacity="0" />
        </linearGradient>
      </defs>
      {/* grid */}
      {dbGrid.map((db) => (
        <g key={db}>
          <line x1={padL} x2={W - padR} y1={yOf(db)} y2={yOf(db)} stroke="currentColor" strokeOpacity={db === 0 ? 0.3 : 0.1} strokeDasharray={db === 0 ? "" : "2 3"} />
          <text x={padL - 4} y={yOf(db) + 3} textAnchor="end" fontSize="9" className="fill-muted-foreground font-mono">
            {db > 0 ? `+${db}` : db}
          </text>
        </g>
      ))}
      {fGrid.map((f) => (
        <g key={f}>
          <line x1={xOf(f)} x2={xOf(f)} y1={padT} y2={H - padB} stroke="currentColor" strokeOpacity={0.08} />
          <text x={xOf(f)} y={H - 4} textAnchor="middle" fontSize="9" className="fill-muted-foreground font-mono">
            {f >= 1000 ? `${f / 1000}k` : f}
          </text>
        </g>
      ))}
      {/* curve fill + stroke */}
      <path d={areaPath} fill="url(#eq-fill)" />
      <path d={path} fill="none" stroke="hsl(var(--knob-glow))" strokeWidth="1.8" strokeLinejoin="round" />
    </svg>
  );
}

/* ---------- 3-band Comp curve (compression transfer) ---------- */
export function CompTransferCurve({
  threshold,
  ratio,
  label,
  height = 110,
}: {
  threshold: number; // dB (-96..0)
  ratio: number; // raw 0-255 → 1..20:1
  label?: string;
  height?: number;
}) {
  const W = 600;
  const H = height;
  const padL = 28;
  const padR = 8;
  const padT = 8;
  const padB = 18;
  const innerW = W - padL - padR;
  const innerH = H - padT - padB;

  const ratioVal = 1 + (ratio / 255) * 19; // 1:1 .. 20:1
  // input range -60..0 dB
  const xOf = (db: number) => padL + ((db + 60) / 60) * innerW;
  const yOf = (db: number) => padT + ((-db) / 60) * innerH;

  const pts: { i: number; o: number }[] = [];
  for (let i = -60; i <= 0; i += 1) {
    const o = i < threshold ? i : threshold + (i - threshold) / ratioVal;
    pts.push({ i, o });
  }
  const path = pts
    .map((p, i) => `${i === 0 ? "M" : "L"}${xOf(p.i).toFixed(1)},${yOf(p.o).toFixed(1)}`)
    .join(" ");

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-full block" preserveAspectRatio="none">
      {/* grid every 10dB */}
      {[-60, -50, -40, -30, -20, -10, 0].map((d) => (
        <g key={d}>
          <line x1={xOf(d)} x2={xOf(d)} y1={padT} y2={H - padB} stroke="currentColor" strokeOpacity={0.08} />
          <line x1={padL} x2={W - padR} y1={yOf(d)} y2={yOf(d)} stroke="currentColor" strokeOpacity={0.08} />
          <text x={xOf(d)} y={H - 4} textAnchor="middle" fontSize="8" className="fill-muted-foreground font-mono">
            {d}
          </text>
          <text x={padL - 4} y={yOf(d) + 3} textAnchor="end" fontSize="8" className="fill-muted-foreground font-mono">
            {d}
          </text>
        </g>
      ))}
      {/* unity line */}
      <line x1={xOf(-60)} x2={xOf(0)} y1={yOf(-60)} y2={yOf(0)} stroke="currentColor" strokeOpacity={0.25} strokeDasharray="3 3" />
      {/* threshold marker */}
      <line x1={xOf(threshold)} x2={xOf(threshold)} y1={padT} y2={H - padB} stroke="hsl(var(--knob-glow))" strokeOpacity={0.4} strokeDasharray="2 2" />
      {/* curve */}
      <path d={path} fill="none" stroke="hsl(var(--knob-glow))" strokeWidth="1.8" />
      {label && (
        <text x={W - padR - 4} y={padT + 10} textAnchor="end" fontSize="9" className="fill-muted-foreground font-mono">
          {label} · ratio {ratioVal.toFixed(1)}:1
        </text>
      )}
    </svg>
  );
}
