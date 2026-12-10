import type { CSSProperties } from 'react';

/** Wall dressing in the home frame's own coordinates (viewBox = frame), so it scales with the guitar and its hotspots. Purely decorative. */
const pick = 'M0 -30 C 17 -30 26 -20 24 -6 C 21 12 8 30 0 34 C -8 30 -21 12 -24 -6 C -26 -20 -17 -30 0 -30 Z';
const PICKS = [
  { x: 812, y: 668, r: -18, c: ['#3a3631', '#1d1b19'] },
  { x: 876, y: 640, r: 14, c: ['#8a2f25', '#4a1712'] },
  { x: 856, y: 722, r: 172, c: ['#4f5a3e', '#262c1d'] },
  { x: 930, y: 700, r: 32, c: ['#9a7a55', '#5a4228'] },
];

export function WallDecor({ style }: { style: CSSProperties }) {
  return <svg className="wall-decor" style={style} viewBox="128 130 1536 945" preserveAspectRatio="none" aria-hidden>
    <defs>
      <linearGradient id="wd-panel" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#ffffff" stopOpacity=".06" /><stop offset="1" stopColor="#000000" stopOpacity=".06" /></linearGradient>
      <filter id="wd-shadow" x="-10%" y="-10%" width="125%" height="130%"><feDropShadow dx="0" dy="10" stdDeviation="12" floodColor="#000" floodOpacity=".55" /></filter>
      <filter id="wd-soft" x="-30%" y="-30%" width="160%" height="170%"><feDropShadow dx="2" dy="6" stdDeviation="4" floodColor="#000" floodOpacity=".6" /></filter>
      <linearGradient id="wd-brush" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#e4e1da" /><stop offset=".35" stopColor="#9d9890" /><stop offset=".6" stopColor="#d6d2ca" /><stop offset="1" stopColor="#7b766f" /></linearGradient>
      <pattern id="wd-lines" width="200" height="1.6" patternUnits="userSpaceOnUse"><rect width="200" height=".7" fill="#ffffff22" /></pattern>
      <radialGradient id="wd-nail" cx=".35" cy=".3" r=".8"><stop offset="0" stopColor="#d9d6cf" /><stop offset=".5" stopColor="#77736c" /><stop offset="1" stopColor="#2a2825" /></radialGradient>
      <radialGradient id="wd-disc" cx=".5" cy=".5" r=".5"><stop offset="0" stopColor="#111" /><stop offset=".34" stopColor="#111" /><stop offset=".35" stopColor="#5b4a35" /><stop offset=".37" stopColor="#0c0c0c" /><stop offset="1" stopColor="#070707" /></radialGradient>
      <clipPath id="wd-disc-clip"><rect x="1380" y="380" width="300" height="152" /></clipPath>
    </defs>
    {/* raised wall boards behind each module */}
    <g filter="url(#wd-shadow)">
      <rect className="wd-board" x="140" y="208" width="790" height="600" fill="url(#wd-panel)" />
      <rect className="wd-board" x="918" y="138" width="634" height="300" fill="url(#wd-panel)" />
      <rect className="wd-board" x="676" y="770" width="884" height="300" fill="url(#wd-panel)" />
    </g>
    {/* vinyl in its sleeve, opening up so it sits rather than slips */}
    <g filter="url(#wd-soft)">
      <g clipPath="url(#wd-disc-clip)">
        <circle cx="1572" cy="532" r="84" fill="url(#wd-disc)" />
        {[0.5, 0.62, 0.74, 0.86].map(k => <circle key={k} cx="1572" cy="532" r={84 * k} fill="none" stroke="#ffffff10" strokeWidth="1" />)}
        <path d="M1510 480 A84 84 0 0 1 1560 450" stroke="#ffffff30" strokeWidth="3" fill="none" />
      </g>
      <rect x="1478" y="532" width="186" height="210" fill="#2f2d2a" stroke="#00000080" />
      <rect x="1478" y="532" width="186" height="210" fill="url(#wd-lines)" opacity=".25" />
    </g>
    {/* guitar picks */}
    <defs>{PICKS.map((p, i) => <linearGradient key={i} id={`wd-pick${i}`} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor={p.c[0]} /><stop offset="1" stopColor={p.c[1]} /></linearGradient>)}</defs>
    {PICKS.map((p, i) => <g key={i} transform={`translate(${p.x} ${p.y}) rotate(${p.r})`} filter="url(#wd-soft)">
      <path d={pick} fill={`url(#wd-pick${i})`} stroke="#00000066" />
      <path d="M-14 -20 C -6 -25 8 -25 14 -20" stroke="#ffffff26" strokeWidth="2" fill="none" />
    </g>)}
    {/* Aeroband nameplate on two nails */}
    <g>
      <path d="M262 808 L240 900 M338 808 L360 900" stroke="#6b5f4f" strokeWidth="2.2" fill="none" />
      <g filter="url(#wd-soft)">
        <rect x="200" y="896" width="200" height="62" rx="7" fill="url(#wd-brush)" stroke="#3b3833" strokeWidth="1.5" />
        <rect x="200" y="896" width="200" height="62" rx="7" fill="url(#wd-lines)" opacity=".5" />
        <rect x="207" y="903" width="186" height="48" rx="4" fill="none" stroke="#00000040" />
        <circle cx="240" cy="900" r="3" fill="#4a4640" /><circle cx="360" cy="900" r="3" fill="#4a4640" />
        <text x="300" y="938" textAnchor="middle" fontFamily="var(--font-sans), system-ui, sans-serif" fontSize="27" fontStyle="italic" fontWeight="800" fill="#3a3631" stroke="#ffffff55" strokeWidth=".6" letterSpacing="1">Aeroband</text>
      </g>
      <circle cx="262" cy="806" r="8" fill="url(#wd-nail)" filter="url(#wd-soft)" />
      <circle cx="338" cy="806" r="8" fill="url(#wd-nail)" filter="url(#wd-soft)" />
    </g>
  </svg>;
}
