// 1:1 extraction from create_tabbed_knobs_multiPage_ui_XMOS_changeOrderV2.m
// Each effect = one tab. Knob values 0-255. Command format: prefix + values.join(' ') + CR/LF.

export type MapKind =
  | { kind: "raw" } // shows 0-255 integer
  | { kind: "linear"; min: number; max: number; unit: string; decimals?: number }
  | { kind: "lowType" } // <128 lowCut, else lowShelf
  | { kind: "highType" } // <128 HiCut, else HiShelf
  | { kind: "rollOff" } // <85 -6dB, <170 -12dB, else -24dB
  | { kind: "lookahead" } // <85 64, <170 128, else 256
  | { kind: "onoff" } // 0=ON, 255=OFF (per device firmware)
  | { kind: "enum"; options: { value: number; label: string }[] };

export type KnobDef = {
  name: string;
  initial: number;
  map: MapKind;
};

export type GroupDef = {
  title: string;
  knobIndices: number[]; // 0-based into knobs[]
};

export type EffectPage = {
  id: string;
  title: string;
  tile: 0 | 1; // I2S route
  commandPrefix: string; // e.g. "CD0FB0009="
  knobs: KnobDef[];
  groups?: GroupDef[]; // EQ / Comp split into LOW/MID/HIGH etc.
};

const RAW: MapKind = { kind: "raw" };

// EQ pages share these per-knob mappings
const EQ_KNOBS: KnobDef[] = [
  { name: "Low type", initial: 0, map: { kind: "lowType" } },
  { name: "Low cut roll off", initial: 85, map: { kind: "rollOff" } },
  { name: "Low cut freq", initial: 32, map: { kind: "linear", min: 60, max: 220, unit: "Hz", decimals: 0 } },
  { name: "Low shelf gain", initial: 128, map: { kind: "linear", min: -12, max: 12, unit: "dB", decimals: 1 } },
  { name: "Low shelf freq", initial: 32, map: { kind: "linear", min: 60, max: 220, unit: "Hz", decimals: 0 } },
  { name: "Mid range", initial: 121, map: { kind: "linear", min: 0.1, max: 2, unit: "", decimals: 2 } },
  { name: "Mid gain", initial: 128, map: { kind: "linear", min: -12, max: 12, unit: "dB", decimals: 1 } },
  { name: "Mid freq", initial: 45, map: { kind: "linear", min: 220, max: 8000, unit: "Hz", decimals: 0 } },
  { name: "Hi type", initial: 0, map: { kind: "highType" } },
  { name: "Hi cut roll off", initial: 85, map: { kind: "rollOff" } },
  { name: "Hi cut freq", initial: 170, map: { kind: "linear", min: 6000, max: 12000, unit: "Hz", decimals: 0 } },
  { name: "Hi shelf gain", initial: 128, map: { kind: "linear", min: -12, max: 12, unit: "dB", decimals: 1 } },
  { name: "Hi shelf freq", initial: 170, map: { kind: "linear", min: 6000, max: 12000, unit: "Hz", decimals: 0 } },
];

const EQ_GROUPS: GroupDef[] = [
  { title: "LOW", knobIndices: [0, 1, 2, 3, 4] },
  { title: "MID", knobIndices: [5, 6, 7] },
  { title: "HIGH", knobIndices: [8, 9, 10, 11, 12] },
];

// 3band Comp knobs
const COMP_KNOBS: KnobDef[] = [
  { name: "Low freq", initial: 71, map: { kind: "linear", min: 80, max: 880, unit: "Hz", decimals: 0 } },
  { name: "Hi freq", initial: 62, map: { kind: "linear", min: 1100, max: 20000, unit: "Hz", decimals: 0 } },
  { name: "Global gain", initial: 128, map: { kind: "linear", min: -12, max: 12, unit: "dB", decimals: 1 } },
  { name: "Lookahead", initial: 85, map: { kind: "lookahead" } },
  // Low band
  { name: "LowBand threshold", initial: 255, map: { kind: "linear", min: -96, max: 0, unit: "dB", decimals: 1 } },
  { name: "LowBand ratio", initial: 128, map: RAW },
  { name: "LowBand gain", initial: 128, map: RAW },
  { name: "LowBand attack", initial: 3, map: RAW },
  { name: "LowBand release", initial: 18, map: RAW },
  // Mid band
  { name: "MidBand threshold", initial: 255, map: { kind: "linear", min: -96, max: 0, unit: "dB", decimals: 1 } },
  { name: "MidBand ratio", initial: 128, map: RAW },
  { name: "MidBand gain", initial: 128, map: RAW },
  { name: "MidBand attack", initial: 3, map: RAW },
  { name: "MidBand release", initial: 18, map: RAW },
  // Hi band
  { name: "HiBand threshold", initial: 255, map: { kind: "linear", min: -96, max: 0, unit: "dB", decimals: 1 } },
  { name: "HiBand ratio", initial: 128, map: RAW },
  { name: "HiBand gain", initial: 128, map: RAW },
  { name: "HiBand attack", initial: 3, map: RAW },
  { name: "HiBand release", initial: 18, map: RAW },
];

const COMP_GROUPS: GroupDef[] = [
  { title: "GLOBAL", knobIndices: [0, 1, 2, 3] },
  { title: "LOW BAND", knobIndices: [4, 5, 6, 7, 8] },
  { title: "MID BAND", knobIndices: [9, 10, 11, 12, 13] },
  { title: "HIGH BAND", knobIndices: [14, 15, 16, 17, 18] },
];

// Per-knob overrides keyed by "<pageId>:<knobName>"
const KNOB_OVERRIDES: Record<string, MapKind> = {};

// Reverb Mode: 0/1/2/3 → Hall/Plate/Room/Chamber (typical XMOS reverb modes)
const REVERB_MODE: MapKind = {
  kind: "enum",
  options: [
    { value: 0, label: "Hall" },
    { value: 1, label: "Plate" },
    { value: 2, label: "Room" },
    { value: 3, label: "Chamber" },
  ],
};
// Reverb Type: 0 = Stereo, 1 = Mono (best guess; adjust if firmware differs)
const REVERB_TYPE: MapKind = {
  kind: "enum",
  options: [
    { value: 0, label: "Stereo" },
    { value: 1, label: "Mono" },
  ],
};
// LFO waveform for Tremolo / AutoPan / Chorus
const WAVEFORM: MapKind = {
  kind: "enum",
  options: [
    { value: 0, label: "Sine" },
    { value: 1, label: "Triangle" },
    { value: 2, label: "Square" },
    { value: 3, label: "Saw" },
  ],
};
// Delay Mode
const DELAY_MODE: MapKind = {
  kind: "enum",
  options: [
    { value: 0, label: "Mono" },
    { value: 1, label: "Stereo" },
    { value: 2, label: "Ping-Pong" },
  ],
};

["reverb_t0", "reverb_t1"].forEach((pid) => {
  KNOB_OVERRIDES[`${pid}:Mode`] = REVERB_MODE;
  KNOB_OVERRIDES[`${pid}:Type`] = REVERB_TYPE;
});
KNOB_OVERRIDES["tremolo:WaveForm"] = WAVEFORM;
KNOB_OVERRIDES["autopan:WaveForm"] = WAVEFORM;
KNOB_OVERRIDES["delay:Mode"] = DELAY_MODE;

// helper to build simple pages
function simple(
  id: string,
  title: string,
  tile: 0 | 1,
  commandPrefix: string,
  pairs: [string, number][],
): EffectPage {
  return {
    id,
    title,
    tile,
    commandPrefix,
    knobs: pairs.map(([n, v]) => {
      const override = KNOB_OVERRIDES[`${id}:${n}`];
      const map: MapKind = override ?? (n === "ON/OFF" ? { kind: "onoff" } : RAW);
      return { name: n, initial: v, map };
    }),
  };
}

export const EFFECT_PAGES: EffectPage[] = [
  // 1
  { id: "eq_t0", title: "EQ_T0", tile: 0, commandPrefix: "CD0FB0113=", knobs: EQ_KNOBS, groups: EQ_GROUPS },
  // 2
  simple("reverb_t0", "Reverb_T0", 0, "CD0FB0009=", [
    ["HighFrequencyDamping", 170],
    ["Decay", 58],
    ["Diffusion", 128],
    ["Mode", 0],
    ["Width", 255],
    ["Mix", 128],
    ["Type", 0],
    ["lowShelfGain", 96],
    ["highShelfGain", 128],
  ]),
  // 3
  simple("chorus", "Chorus", 1, "CD1FB0104=", [
    ["Volume", 255],
    ["Rate", 94],
    ["Depth", 255],
    ["Spread", 255],
  ]),
  // 4
  simple("delay", "Delay", 1, "CD1FB0304=", [
    ["Time", 128],
    ["Feedback", 128],
    ["Mix", 128],
    ["Mode", 0],
  ]),
  // 5
  simple("vox_ac30", "VoxAC30", 1, "CD1FB0406=", [
    ["Gain", 25],
    ["Bass", 128],
    ["Treble", 128],
    ["Cut", 0],
    ["MasterVolume", 128],
    ["ON/OFF", 255],
  ]),
  // 6
  simple("fender_twin_reverb", "FenderTwinReverb", 1, "CD1FB0606=", [
    ["Gain", 128],
    ["Bass", 128],
    ["Mid", 128],
    ["Treble", 128],
    ["Level", 128],
    ["ON/OFF", 255],
  ]),
  // 7
  simple("marshall_jcm800", "MarshallJCM800", 1, "CD1FB0507=", [
    ["Gain", 128],
    ["Bass", 128],
    ["Mid", 128],
    ["Treble", 128],
    ["Level", 128],
    ["Presence", 128],
    ["ON/OFF", 255],
  ]),
  // 8
  {
    id: "comp_t0",
    title: "3bandComp_T0",
    tile: 0,
    commandPrefix: "CD0FB0219=",
    knobs: COMP_KNOBS,
    groups: COMP_GROUPS,
  },
  // 9
  simple("mesa_boogie", "MesaBoogie", 1, "CD1FB0707=", [
    ["Gain", 4],
    ["Bass", 128],
    ["Mid", 128],
    ["Treble", 128],
    ["Presence", 128],
    ["Volume", 128],
    ["ON/OFF", 255],
  ]),
  // 10
  simple("diezel_ch4", "DiezelCH4", 1, "CD1FB0807=", [
    ["Gain", 128],
    ["Bass", 128],
    ["Mid", 128],
    ["Treble", 128],
    ["Presence", 128],
    ["Volume", 128],
    ["ON/OFF", 255],
  ]),
  // 11
  simple("marshall_super_l", "MarshallSuperL", 1, "CD1FB0906=", [
    ["Gain", 128],
    ["Bass", 128],
    ["Mid", 128],
    ["Treble", 128],
    ["Presence", 128],
    ["Volume", 128],
  ]),
  // 12
  simple("ts808", "Ts808", 1, "CD1FB1004=", [
    ["Gain", 128],
    ["Tone", 128],
    ["Level", 128],
    ["ON/OFF", 255],
  ]),
  // 13
  simple("vox212", "Vox212", 1, "CD1FB1102=", [
    ["ON/OFF", 255],
    ["Volume", 57],
  ]),
  // 15 (14 was commented out in MATLAB)
  { id: "eq_t1", title: "EQ_T1", tile: 1, commandPrefix: "CD1FB0213=", knobs: EQ_KNOBS, groups: EQ_GROUPS },
  // 16
  simple("reverb_t1", "Reverb_T1", 1, "CD1FB0009=", [
    ["HighFrequencyDamping", 170],
    ["Decay", 58],
    ["Diffusion", 128],
    ["Mode", 0],
    ["Width", 255],
    ["Mix", 128],
    ["Type", 0],
    ["lowShelfGain", 96],
    ["highShelfGain", 128],
  ]),
  // 17
  simple("mesa412", "Mesa412", 1, "CD1FB1202=", [
    ["ON/OFF", 255],
    ["Volume", 57],
  ]),
  // 18
  simple("marshall212", "Marshall212", 1, "CD1FB1302=", [
    ["ON/OFF", 255],
    ["Volume", 57],
  ]),
  // 19
  simple("marshall412", "Marshall412", 1, "CD1FB1402=", [
    ["ON/OFF", 255],
    ["Volume", 57],
  ]),
  // 20
  simple("fender_twin_rev_212", "FenderTwinRev212", 1, "CD1FB1502=", [
    ["ON/OFF", 255],
    ["Volume", 57],
  ]),
  // 21
  simple("diezel412", "Diezel412", 1, "CD1FB1602=", [
    ["ON/OFF", 255],
    ["Volume", 57],
  ]),
  // 22
  simple("isp_ng", "ISP_NG", 1, "CD1FB1702=", [
    ["ON/OFF", 255],
    ["Threshold", 128],
  ]),
  // 23
  simple("mxr_dis_plus", "MxrDisPlus", 1, "CD1FB1803=", [
    ["Distortion", 128],
    ["Level", 128],
    ["ON/OFF", 255],
  ]),
  // 24
  simple("vintage_proco_rat", "Vintage_ProcoRat", 1, "CD1FB1904=", [
    ["Distortion", 128],
    ["Filter", 128],
    ["Volume", 128],
    ["ON/OFF", 255],
  ]),
  // 25
  simple("boss_bd2", "Boss BD-2", 1, "CD1FB2004=", [
    ["Gain", 128],
    ["Tone", 128],
    ["Volume", 128],
    ["ON/OFF", 255],
  ]),
  // 26
  simple("guitar_eq1", "GuitarEQ1", 1, "CD1FB2107=", [
    ["80Hz", 128],
    ["240Hz", 128],
    ["750Hz", 128],
    ["2.2KHz", 128],
    ["6.6KHz", 128],
    ["Volume", 128],
    ["ON/OFF", 255],
  ]),
  // 27
  simple("big_muff", "BigMuff", 1, "CD1FB2204=", [
    ["Sustain", 128],
    ["Tone", 128],
    ["Volume", 128],
    ["ON/OFF", 255],
  ]),
  // 28
  simple("compressor", "Compressor", 1, "CD1FB2306=", [
    ["MakeUp Gain", 128],
    ["Lookahead", 85],
    ["attack time", 3],
    ["release time", 18],
    ["Ratio", 128],
    ["Threshold", 255],
  ]),
  // 29
  simple("fuzzface", "Fuzzface", 1, "CD1FB2403=", [
    ["Fuzz", 128],
    ["Volume", 128],
    ["ON/OFF", 255],
  ]),
  // 30
  simple("tremolo", "Tremolo", 1, "CD1FB2503=", [
    ["Depth", 0],
    ["Rate", 94],
    ["WaveForm", 0],
  ]),
  // 31
  simple("autopan", "AutoPan", 1, "CD1FB2603=", [
    ["Width", 128],
    ["Rate", 94],
    ["WaveForm", 0],
  ]),
];

// Algorithm IDs from comments at top of MATLAB file:
// Tile1 (first I2S): 1: Amp, 2: Cab, 3: Comp, 4: Chorus, 5: Delay, 6: EQ,
//                    7: reverb, 8: Dist, 9: GuitarEQ, 10: ISP_NG, 11: Tremolo, 12: AutoPan
// Tile0 (second I2S, fixed): 3 band comp + EQ + Reverb (use 1, 2, 3 as slot ids)
export const TILE1_ALGOS = [
  { id: 1, name: "Amp" },
  { id: 2, name: "Cab" },
  { id: 3, name: "Comp" },
  { id: 4, name: "Chorus" },
  { id: 5, name: "Delay" },
  { id: 6, name: "EQ" },
  { id: 7, name: "Reverb" },
  { id: 8, name: "Dist" },
  { id: 9, name: "GuitarEQ" },
  { id: 10, name: "ISP_NG" },
  { id: 11, name: "Tremolo" },
  { id: 12, name: "AutoPan" },
];

export const TILE0_SLOTS = [
  { slot: 1, name: "3band Comp" },
  { slot: 2, name: "EQ" },
  { slot: 3, name: "Reverb" },
];

// Map each Tile1 algo ID to the effect-page IDs that belong to it.
// Some categories (Amp / Cab / Dist) have multiple model pages — all are shown when that algo is on.
export const TILE1_ALGO_PAGES: Record<number, string[]> = {
  1: ["vox_ac30", "fender_twin_reverb", "marshall_jcm800", "mesa_boogie", "diezel_ch4", "marshall_super_l"], // Amp
  2: ["vox212", "mesa412", "marshall212", "marshall412", "fender_twin_rev_212", "diezel412"], // Cab
  3: ["compressor"], // Comp
  4: ["chorus"], // Chorus
  5: ["delay"], // Delay
  6: ["eq_t1"], // EQ
  7: ["reverb_t1"], // Reverb
  8: ["ts808", "mxr_dis_plus", "vintage_proco_rat", "boss_bd2", "big_muff", "fuzzface"], // Dist
  9: ["guitar_eq1"], // GuitarEQ
  10: ["isp_ng"], // ISP_NG
  11: ["tremolo"], // Tremolo
  12: ["autopan"], // AutoPan
};

// Tile0 fixed slot → page ID
export const TILE0_SLOT_PAGES: Record<number, string> = {
  1: "comp_t0", // 3band Comp
  2: "eq_t0", // EQ
  3: "reverb_t0", // Reverb
};

// Map a 0-255 raw value through the knob's MapKind into a human display string.
export function formatMapped(name: string, raw: number, m: MapKind): string {
  switch (m.kind) {
    case "raw":
      return `${name}: ${raw}`;
    case "linear": {
      const v = m.min + (m.max - m.min) * raw * (1 / 255);
      const d = m.decimals ?? 0;
      return `${name}: ${v.toFixed(d)}${m.unit ? " " + m.unit : ""}`;
    }
    case "lowType":
      return `${name}: ${raw < 128 ? "lowCut" : "lowShelf"}`;
    case "highType":
      return `${name}: ${raw < 128 ? "HiCut" : "HiShelf"}`;
    case "rollOff":
      return `${name}: ${raw < 85 ? "-6dB/OCT" : raw < 170 ? "-12dB/OCT" : "-24dB/OCT"}`;
    case "lookahead":
      return `${name}: ${raw < 85 ? "64" : raw < 170 ? "128" : "256"}`;
    case "onoff":
      // 0 = ON, 255 = OFF (per device firmware)
      return `${name}: ${raw < 128 ? "ON" : "OFF"}`;
    case "enum": {
      const opt = m.options.find((o) => o.value === raw);
      return `${name}: ${opt ? opt.label : raw}`;
    }
  }
}

// Helper: is this a switch-style knob?
export function isSwitch(m: MapKind): boolean {
  return m.kind === "onoff";
}

export function isEnum(m: MapKind): m is { kind: "enum"; options: { value: number; label: string }[] } {
  return m.kind === "enum";
}
