// XMOS DSP effect catalog — aligned with new firmware enum xmos_algo_id_t.
//
// Each effect page targets a firmware tile and uses the new shell command:
//   cmd_xmos_set_algo_params <tile> <slot> <algoId> <p0> <p1> ... <pN>
//
// Tile mapping (NEW, swapped vs old build):
//   tile 0 = freely-orderable signal chain, up to 5 slots
//   tile 1 = fixed master bus, 3 slots (slot0 = Comp, slot1 = EQ, slot2 = Reverb)
//
// Removed in this firmware version: marshall_super_l, boss_bd2, big_muff,
// fuzzface, guitar_eq1, isp_ng (no longer in xmos_algo_id_t).

export type MapKind =
  | { kind: "raw" } // shows 0-255 integer
  | { kind: "linear"; min: number; max: number; unit: string; decimals?: number }
  | { kind: "lowType" } // <128 lowCut, else lowShelf
  | { kind: "highType" } // <128 HiCut, else HiShelf
  | { kind: "rollOff" } // <85 -6dB, <170 -12dB, else -24dB
  | { kind: "lookahead" } // <85 64, <170 128, else 256
  | { kind: "onoff" } // 0=ON, 255=OFF
  | { kind: "enum"; options: { value: number; label: string }[] };

export type KnobDef = {
  name: string;
  initial: number;
  map: MapKind;
};

export type GroupDef = {
  title: string;
  knobIndices: number[];
};

export type EffectPage = {
  id: string;
  title: string;
  /** Firmware tile (0 = chain, 1 = master bus). */
  tile: 0 | 1;
  /** XMOS algorithm id from xmos_algo_id_t. */
  algoId: number;
  /** Fixed slot number for bus pages (tile=1). Chain pages get slot from order. */
  xmosSlot?: number;
  knobs: KnobDef[];
  groups?: GroupDef[];
};

// XMOS algo IDs from the firmware enum
export const XMOS_ALGO = {
  RES_ID: 0,
  EQ: 1,
  MULTIBAND_COMPRESSOR: 2,
  CHORUS: 3,
  DELAY: 4,
  VOX_AC30: 5,
  JCM800: 6,
  FENDER_TWIN_REVERB: 7,
  MESA_BOOGIE: 8,
  DIEZEL_CH4: 9,
  TS808: 10,
  VOX212: 11,
  MESA412: 12,
  MARSHALL212: 13,
  MARSHALL412: 14,
  FENDER_TWIN_REVERB212: 15,
  DIEZEL412: 16,
  MXR_DIS_PLUS: 17,
  VINTAGE_PROCO_RAT: 18,
  COMPRESSOR: 19,
  REVERB: 20,
  TREMOLO: 21,
  AUTOPAN: 22,
} as const;

// Firmware constants
export const CHAIN_TILE = 0;
export const BUS_TILE = 1;
export const CHAIN_MAX_SLOTS = 5;
export const BUS_SLOT_COUNT = 3;

const RAW: MapKind = { kind: "raw" };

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

const COMP_KNOBS: KnobDef[] = [
  { name: "Low freq", initial: 71, map: { kind: "linear", min: 80, max: 880, unit: "Hz", decimals: 0 } },
  { name: "Hi freq", initial: 62, map: { kind: "linear", min: 1100, max: 20000, unit: "Hz", decimals: 0 } },
  { name: "Global gain", initial: 128, map: { kind: "linear", min: -12, max: 12, unit: "dB", decimals: 1 } },
  { name: "Lookahead", initial: 85, map: { kind: "lookahead" } },
  { name: "LowBand threshold", initial: 255, map: { kind: "linear", min: -96, max: 0, unit: "dB", decimals: 1 } },
  { name: "LowBand ratio", initial: 128, map: RAW },
  { name: "LowBand gain", initial: 128, map: RAW },
  { name: "LowBand attack", initial: 3, map: RAW },
  { name: "LowBand release", initial: 18, map: RAW },
  { name: "MidBand threshold", initial: 255, map: { kind: "linear", min: -96, max: 0, unit: "dB", decimals: 1 } },
  { name: "MidBand ratio", initial: 128, map: RAW },
  { name: "MidBand gain", initial: 128, map: RAW },
  { name: "MidBand attack", initial: 3, map: RAW },
  { name: "MidBand release", initial: 18, map: RAW },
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

const KNOB_OVERRIDES: Record<string, MapKind> = {};

const REVERB_MODE: MapKind = {
  kind: "enum",
  options: [
    { value: 0, label: "Stereo" },
    { value: 1, label: "Mono" },
  ],
};
const REVERB_TYPE: MapKind = {
  kind: "enum",
  options: [
    { value: 0, label: "Room" },
    { value: 100, label: "Hall" },
    { value: 200, label: "Plate" },
  ],
};
const WAVEFORM: MapKind = {
  kind: "enum",
  options: [
    { value: 0, label: "Sine" },
    { value: 1, label: "Triangle" },
    { value: 2, label: "Square" },
    { value: 3, label: "Saw" },
  ],
};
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

function simple(
  id: string,
  title: string,
  tile: 0 | 1,
  algoId: number,
  pairs: [string, number][],
  extra?: { xmosSlot?: number },
): EffectPage {
  return {
    id,
    title,
    tile,
    algoId,
    xmosSlot: extra?.xmosSlot,
    knobs: pairs.map(([n, v]) => {
      const override = KNOB_OVERRIDES[`${id}:${n}`];
      const map: MapKind = override ?? (n === "ON/OFF" ? { kind: "onoff" } : RAW);
      return { name: n, initial: v, map };
    }),
  };
}

// ============================================================================
// PAGES
// ============================================================================
//
// Bus pages (tile=1, fixed slots): comp(slot0) → eq(slot1) → reverb(slot2)
// Chain pages (tile=0, dynamic slot): all the rest.

export const EFFECT_PAGES: EffectPage[] = [
  // ---------- Bus tile (firmware tile 1) ----------
  {
    id: "comp_t0",
    title: "3bandComp (Bus)",
    tile: 1,
    algoId: XMOS_ALGO.MULTIBAND_COMPRESSOR,
    xmosSlot: 0,
    knobs: COMP_KNOBS,
    groups: COMP_GROUPS,
  },
  {
    id: "eq_t0",
    title: "EQ (Bus)",
    tile: 1,
    algoId: XMOS_ALGO.EQ,
    xmosSlot: 1,
    knobs: EQ_KNOBS,
    groups: EQ_GROUPS,
  },
  simple("reverb_t0", "Reverb (Bus)", 1, XMOS_ALGO.REVERB, [
    ["HighFrequencyDamping", 170],
    ["Decay", 58],
    ["Diffusion", 128],
    ["Mode", 0],
    ["Width", 255],
    ["Mix", 128],
    ["Type", 0],
    ["lowShelfGain", 96],
    ["highShelfGain", 128],
  ], { xmosSlot: 2 }),

  // ---------- Chain tile (firmware tile 0) ----------
  // Single-model categories
  simple("chorus", "Chorus", 0, XMOS_ALGO.CHORUS, [
    ["Volume", 255],
    ["Rate", 94],
    ["Depth", 255],
    ["Spread", 255],
  ]),
  simple("delay", "Delay", 0, XMOS_ALGO.DELAY, [
    ["Time", 128],
    ["Feedback", 128],
    ["Mix", 128],
    ["Mode", 0],
  ]),
  simple("compressor", "Compressor", 0, XMOS_ALGO.COMPRESSOR, [
    ["MakeUp Gain", 128],
    ["Lookahead", 85],
    ["attack time", 3],
    ["release time", 18],
    ["Ratio", 128],
    ["Threshold", 255],
  ]),
  { id: "eq_t1", title: "EQ (Chain)", tile: 0, algoId: XMOS_ALGO.EQ, knobs: EQ_KNOBS, groups: EQ_GROUPS },
  simple("reverb_t1", "Reverb (Chain)", 0, XMOS_ALGO.REVERB, [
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
  simple("tremolo", "Tremolo", 0, XMOS_ALGO.TREMOLO, [
    ["Depth", 0],
    ["Rate", 94],
    ["WaveForm", 0],
  ]),
  simple("autopan", "AutoPan", 0, XMOS_ALGO.AUTOPAN, [
    ["Width", 128],
    ["Rate", 94],
    ["WaveForm", 0],
  ]),

  // Amp models (exclusive)
  simple("vox_ac30", "Class A 30", 0, XMOS_ALGO.VOX_AC30, [
    ["Gain", 100],
    ["Bass", 128],
    ["Treble", 128],
    ["Cut", 0],
    ["MasterVolume", 128],
    ["ON/OFF", 255],
  ]),
  simple("fender_twin_reverb", "US Clean 65", 0, XMOS_ALGO.FENDER_TWIN_REVERB, [
    ["Gain", 128],
    ["Bass", 128],
    ["Mid", 128],
    ["Treble", 128],
    ["Level", 128],
    ["ON/OFF", 255],
  ]),
  simple("marshall_jcm800", "Brit 800", 0, XMOS_ALGO.JCM800, [
    ["Gain", 128],
    ["Bass", 128],
    ["Mid", 128],
    ["Treble", 128],
    ["Level", 128],
    ["Presence", 128],
    ["ON/OFF", 255],
  ]),
  simple("mesa_boogie", "Cali Recto", 0, XMOS_ALGO.MESA_BOOGIE, [
    ["Gain", 16],
    ["Bass", 128],
    ["Mid", 128],
    ["Treble", 128],
    ["Presence", 128],
    ["Volume", 128],
    ["ON/OFF", 255],
  ]),
  simple("diezel_ch4", "German Lead", 0, XMOS_ALGO.DIEZEL_CH4, [
    ["Gain", 128],
    ["Bass", 128],
    ["Mid", 128],
    ["Treble", 128],
    ["Presence", 128],
    ["Volume", 128],
    ["ON/OFF", 255],
  ]),

  // Cab models (exclusive)
  simple("vox212", "Class A 212", 0, XMOS_ALGO.VOX212, [["ON/OFF", 255], ["Volume", 114]]),
  simple("mesa412", "Cali 412", 0, XMOS_ALGO.MESA412, [["ON/OFF", 255], ["Volume", 114]]),
  simple("marshall212", "Brit 212", 0, XMOS_ALGO.MARSHALL212, [["ON/OFF", 255], ["Volume", 114]]),
  simple("marshall412", "Brit 412", 0, XMOS_ALGO.MARSHALL412, [["ON/OFF", 255], ["Volume", 114]]),
  simple("fender_twin_rev_212", "US Clean 212", 0, XMOS_ALGO.FENDER_TWIN_REVERB212, [["ON/OFF", 255], ["Volume", 114]]),
  simple("diezel412", "German 412", 0, XMOS_ALGO.DIEZEL412, [["ON/OFF", 255], ["Volume", 114]]),

  // Dist models (exclusive)
  simple("ts808", "Green Drive", 0, XMOS_ALGO.TS808, [
    ["Gain", 128],
    ["Tone", 128],
    ["Level", 128],
    ["ON/OFF", 255],
  ]),
  simple("mxr_dis_plus", "Yellow Dist", 0, XMOS_ALGO.MXR_DIS_PLUS, [
    ["Distortion", 128],
    ["Level", 128],
    ["ON/OFF", 255],
  ]),
  simple("vintage_proco_rat", "Black Rodent", 0, XMOS_ALGO.VINTAGE_PROCO_RAT, [
    ["Distortion", 128],
    ["Filter", 128],
    ["Volume", 128],
    ["ON/OFF", 255],
  ]),
];

// ============================================================================
// Chain category palette (TILE 0 UI grouping). Each category collapses into
// one chain slot; exclusive categories let the user pick one model at a time.
// IDs here are UI grouping IDs, NOT firmware algo IDs.
// ============================================================================

export const TILE1_ALGOS = [
  { id: 1, name: "Amp" },
  { id: 2, name: "Cab" },
  { id: 3, name: "Comp" },
  { id: 4, name: "Chorus" },
  { id: 5, name: "Delay" },
  { id: 6, name: "EQ" },
  { id: 7, name: "Reverb" },
  { id: 8, name: "Dist" },
  { id: 9, name: "Tremolo" },
  { id: 10, name: "AutoPan" },
];

// Category → page ids that belong to it. Order within an exclusive category
// determines the model picker order.
export const TILE1_ALGO_PAGES: Record<number, string[]> = {
  1: ["vox_ac30", "fender_twin_reverb", "marshall_jcm800", "mesa_boogie", "diezel_ch4"], // Amp
  2: ["vox212", "mesa412", "marshall212", "marshall412", "fender_twin_rev_212", "diezel412"], // Cab
  3: ["compressor"],
  4: ["chorus"],
  5: ["delay"],
  6: ["eq_t1"],
  7: ["reverb_t1"],
  8: ["ts808", "mxr_dis_plus", "vintage_proco_rat"], // Dist
  9: ["tremolo"],
  10: ["autopan"],
};

// Bus tile (firmware tile 1) — fixed slot → page id
export const TILE0_SLOTS = [
  { slot: 1, name: "3band Comp" },
  { slot: 2, name: "EQ" },
  { slot: 3, name: "Reverb" },
];

export const TILE0_SLOT_PAGES: Record<number, string> = {
  1: "comp_t0",
  2: "eq_t0",
  3: "reverb_t0",
};

// Fixed mapping for bus tile slots 0..2 (firmware tile 1)
export const BUS_SLOT_ALGOIDS = [
  XMOS_ALGO.MULTIBAND_COMPRESSOR, // slot 0
  XMOS_ALGO.EQ,                    // slot 1
  XMOS_ALGO.REVERB,                // slot 2
];

// ============================================================================
// Shell command builders (new firmware protocol)
// ============================================================================

/** cmd_xmos_set_algo_params <tile> <slot> <algoId> <p0> ... */
export function cmdSetAlgoParams(
  tile: 0 | 1,
  slot: number,
  algoId: number,
  values: number[],
): string {
  return `cmd_xmos_set_algo_params ${tile} ${slot} ${algoId} ${toWireValues(tile, algoId, values).join(" ")}`;
}

// ============================================================================
// UI ↔ firmware value scaling. The UI always shows 0..255; some amp/cab/dist
// parameters only accept a smaller real range on the DSP (input was too hot).
// ============================================================================
const AMP_ALGOS = new Set<number>([5, 6, 7, 8, 9]);
const CAB_ALGOS = new Set<number>([11, 12, 13, 14, 15, 16]);
const DIST_ALGOS = new Set<number>([10, 17, 18]);
const LEVEL_NAMES = new Set(["mastervolume", "volume", "level"]);

/** Real firmware max for one knob of a Tile 0 chain algo, or 255 when unscaled. */
export function wireMax(tile: number, algoId: number, knobName: string): number {
  if (tile !== 0) return 255;
  const n = knobName.toLowerCase();
  if (AMP_ALGOS.has(algoId) || DIST_ALGOS.has(algoId)) {
    if (n === "gain" || n === "distortion") return 64;
    if (LEVEL_NAMES.has(n)) return 127;
  }
  if (CAB_ALGOS.has(algoId) && n === "volume") return 127;
  return 255;
}

function knobNames(tile: number, algoId: number): string[] {
  return EFFECT_PAGES.find((p) => p.tile === tile && p.algoId === algoId)?.knobs.map((k) => k.name) ?? [];
}

/** UI values (0..255) → bytes sent to the firmware. */
export function toWireValues(tile: number, algoId: number, values: number[]): number[] {
  const names = knobNames(tile, algoId);
  return values.map((v, i) => {
    const max = wireMax(tile, algoId, names[i] ?? "");
    return max === 255 ? v : Math.round((v * max) / 255);
  });
}

/** Bytes read from the firmware → UI values (0..255). */
export function fromWireValues(tile: number, algoId: number, values: number[]): number[] {
  const names = knobNames(tile, algoId);
  return values.map((v, i) => {
    const max = wireMax(tile, algoId, names[i] ?? "");
    // In range: a real firmware value, scale up. Above range: an old file saved
    // at full 0..255 scale, so it already is a UI value; keep it (never pin 255).
    if (max === 255) return Math.max(0, Math.min(255, v));
    return v <= max ? Math.round((v * 255) / max) : Math.min(255, v);
  });
}

/** cmd_xmos_set_slot_enable <tile> <slot> <0|1> */
export function cmdSetSlotEnable(tile: 0 | 1, slot: number, enable: boolean): string {
  return `cmd_xmos_set_slot_enable ${tile} ${slot} ${enable ? 1 : 0}`;
}

/**
 * Slot clear command name. Firmware C API is `xmos_set_slot_clean(tile, slot)`;
 * if the shell wrapper is named differently, change this single constant.
 */
export const SLOT_CLEAN_CMD = "cmd_xmos_set_slot_clean";

/** cmd_xmos_set_slot_clean <tile> <slot> */
export function cmdSetSlotClean(tile: 0 | 1, slot: number): string {
  return `${SLOT_CLEAN_CMD} ${tile} ${slot}`;
}

/** cmd_xmos_set_slot_algo_select <tile> <s0> <s1> <s2> <s3> <s4> (always 5 values) */
export function cmdSetSlotAlgoSelect(tile: 0 | 1, slots: number[]): string {
  const padded = [0, 0, 0, 0, 0];
  for (let i = 0; i < Math.min(slots.length, 5); i++) padded[i] = slots[i] ?? 0;
  return `cmd_xmos_set_slot_algo_select ${tile} ${padded.join(" ")}`;
}

/** cmd_xmos_set_gain_ctrl <name> <0-127> */
export function cmdSetGain(name: string, value: number): string {
  return `cmd_xmos_set_gain_ctrl ${name} ${value}`;
}

/** cmd_xmos_set_mute_ctrl <name> <0|1> */
export function cmdSetMute(name: string, muted: boolean): string {
  return `cmd_xmos_set_mute_ctrl ${name} ${muted ? 1 : 0}`;
}

// ============================================================================
// Display formatters
// ============================================================================

export function formatMapped(_name: string, raw: number, m: MapKind): string {
  switch (m.kind) {
    case "raw":
      return `${raw}`;
    case "linear": {
      const v = m.min + (m.max - m.min) * raw * (1 / 255);
      const d = m.decimals ?? 0;
      return `${v.toFixed(d)}${m.unit ? " " + m.unit : ""}`;
    }
    case "lowType":
      return raw < 128 ? "lowCut" : "lowShelf";
    case "highType":
      return raw < 128 ? "HiCut" : "HiShelf";
    case "rollOff":
      return raw < 85 ? "-6dB/OCT" : raw < 170 ? "-12dB/OCT" : "-24dB/OCT";
    case "lookahead":
      return raw < 85 ? "64" : raw < 170 ? "128" : "256";
    case "onoff":
      return raw < 128 ? "ON" : "OFF";
    case "enum": {
      const opt = m.options.find((o) => o.value === raw);
      return opt ? opt.label : `${raw}`;
    }
  }
}

export function isSwitch(m: MapKind): boolean {
  return m.kind === "onoff";
}

export function isEnum(m: MapKind): m is { kind: "enum"; options: { value: number; label: string }[] } {
  return m.kind === "enum";
}

// ============================================================================
// Slot resolution helpers
// ============================================================================

/** Map a page id → its UI category id (in TILE1_ALGO_PAGES) if it is a chain page. */
export function categoryForPage(pageId: string): number | null {
  for (const [cid, ids] of Object.entries(TILE1_ALGO_PAGES)) {
    if (ids.includes(pageId)) return Number(cid);
  }
  return null;
}

/** Compute the firmware slot for a given page given current chain order / bus state. */
export function slotForPage(
  page: EffectPage,
  chainOrder: number[],
): number | null {
  if (page.tile === BUS_TILE) {
    return page.xmosSlot ?? null;
  }
  const cat = categoryForPage(page.id);
  if (cat === null) return null;
  const idx = chainOrder.indexOf(cat);
  return idx >= 0 ? idx : null;
}
