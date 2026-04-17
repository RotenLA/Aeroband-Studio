// Per-page visual metadata for the half-skeuomorphic DevicePanel.
// kind picks the CSS device illustration on the left.
// accent is an HSL hue (0-360). subtitle is rendered as the device "model" label.

export type DeviceKind =
  | "amp" // guitar amp head (Vox/Marshall/Fender/Mesa/Diezel)
  | "cab" // speaker cabinet (1x12 / 2x12 / 4x12)
  | "stomp" // overdrive/distortion/fuzz pedal
  | "rack-eq" // rack EQ
  | "rack-comp" // rack compressor
  | "rack-reverb" // rack reverb
  | "rack-delay" // rack delay
  | "modulation" // chorus/tremolo/autopan
  | "gate"; // noise gate

export type DeviceMeta = {
  kind: DeviceKind;
  subtitle: string; // "British 30W combo · 1959"
  brand?: string; // shown small on faceplate
  accentHue?: number; // 0-360, falls back to amber
  cabConfig?: "1x12" | "2x12" | "4x12";
};

// keyed by EffectPage.id
export const DEVICE_META: Record<string, DeviceMeta> = {
  // ---- TILE 0 racks ----
  eq_t0: { kind: "rack-eq", subtitle: "5-band parametric · Tile 0", brand: "XMOS DSP", accentHue: 38 },
  comp_t0: { kind: "rack-comp", subtitle: "3-band multiband comp · Tile 0", brand: "XMOS DSP", accentHue: 200 },
  reverb_t0: { kind: "rack-reverb", subtitle: "Hall / Plate / Room / Chamber · Tile 0", brand: "XMOS DSP", accentHue: 280 },

  // ---- TILE 1 racks ----
  eq_t1: { kind: "rack-eq", subtitle: "5-band parametric · Tile 1", brand: "XMOS DSP", accentHue: 38 },
  reverb_t1: { kind: "rack-reverb", subtitle: "Hall / Plate / Room / Chamber · Tile 1", brand: "XMOS DSP", accentHue: 280 },
  delay: { kind: "rack-delay", subtitle: "Mono / Stereo / Ping-Pong", brand: "XMOS DSP", accentHue: 160 },
  compressor: { kind: "rack-comp", subtitle: "Single-band lookahead", brand: "XMOS DSP", accentHue: 200 },
  guitar_eq1: { kind: "rack-eq", subtitle: "5-band graphic · guitar voicing", brand: "XMOS DSP", accentHue: 38 },
  isp_ng: { kind: "gate", subtitle: "Noise gate · ISP-style", brand: "Decimator", accentHue: 0 },

  // ---- AMPS (Tile 1) ----
  vox_ac30: { kind: "amp", subtitle: "British 30W class-A combo", brand: "Vox AC30", accentHue: 28 },
  fender_twin_reverb: { kind: "amp", subtitle: "American clean · 2x12 combo", brand: "Fender Twin", accentHue: 12 },
  marshall_jcm800: { kind: "amp", subtitle: "British high-gain head · 100W", brand: "Marshall JCM800", accentHue: 45 },
  mesa_boogie: { kind: "amp", subtitle: "American boutique · Dual Rectifier", brand: "Mesa/Boogie", accentHue: 8 },
  diezel_ch4: { kind: "amp", subtitle: "German modern metal · CH4", brand: "Diezel", accentHue: 0 },
  marshall_super_l: { kind: "amp", subtitle: "Plexi Super Lead · 1959", brand: "Marshall", accentHue: 45 },

  // ---- CABS (Tile 1) ----
  vox212: { kind: "cab", subtitle: "Vox 2x12 · Celestion Blue", brand: "Vox", cabConfig: "2x12", accentHue: 28 },
  mesa412: { kind: "cab", subtitle: "Mesa 4x12 · V30", brand: "Mesa", cabConfig: "4x12", accentHue: 8 },
  marshall212: { kind: "cab", subtitle: "Marshall 2x12 · G12T-75", brand: "Marshall", cabConfig: "2x12", accentHue: 45 },
  marshall412: { kind: "cab", subtitle: "Marshall 4x12 · 1960A", brand: "Marshall", cabConfig: "4x12", accentHue: 45 },
  fender_twin_rev_212: { kind: "cab", subtitle: "Fender 2x12 · Jensen", brand: "Fender", cabConfig: "2x12", accentHue: 12 },
  diezel412: { kind: "cab", subtitle: "Diezel 4x12 · V30", brand: "Diezel", cabConfig: "4x12", accentHue: 0 },

  // ---- DIST / DRIVE (Tile 1) ----
  ts808: { kind: "stomp", subtitle: "Tube Screamer · mid-hump OD", brand: "Ibanez TS808", accentHue: 50 },
  mxr_dis_plus: { kind: "stomp", subtitle: "Hard-clip distortion", brand: "MXR Dist+", accentHue: 50 },
  vintage_proco_rat: { kind: "stomp", subtitle: "LM308 fuzz/dist hybrid", brand: "ProCo RAT", accentHue: 0 },
  boss_bd2: { kind: "stomp", subtitle: "Blues Driver · transparent OD", brand: "Boss BD-2", accentHue: 220 },
  big_muff: { kind: "stomp", subtitle: "Sustained fuzz", brand: "EHX Big Muff", accentHue: 320 },
  fuzzface: { kind: "stomp", subtitle: "Germanium fuzz · 1966", brand: "Fuzz Face", accentHue: 0 },

  // ---- MODULATION (Tile 1) ----
  chorus: { kind: "modulation", subtitle: "Stereo chorus · LFO", brand: "XMOS DSP", accentHue: 180 },
  tremolo: { kind: "modulation", subtitle: "Amplitude tremolo · LFO", brand: "XMOS DSP", accentHue: 180 },
  autopan: { kind: "modulation", subtitle: "Stereo auto-pan · LFO", brand: "XMOS DSP", accentHue: 180 },
};

const FALLBACK: DeviceMeta = {
  kind: "stomp",
  subtitle: "Effect module",
  accentHue: 38,
};

export function getDeviceMeta(pageId: string): DeviceMeta {
  return DEVICE_META[pageId] ?? FALLBACK;
}
