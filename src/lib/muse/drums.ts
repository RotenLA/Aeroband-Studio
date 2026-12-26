// Drum-mode generator: a whole arrangement skeleton in one file,
// split by MIDI markers (intro A/B, main, bridge, fill, chorus, outro).

import {
  compoundDiv,
  densityWith,
  maxOnsetsPerBar,
  ornament,
  pulseBpm,
  scaleDiv,
  scaleSwing,
} from "./density";
import type { DensityMod } from "./density";
import { capDensity, fixOverlaps, humanizeDepth, humanizeNotes } from "./humanize";
import { Rng, hashString } from "./rng";
import { accentLevel, expandVelocity, microTiming, tierVelocity } from "./accent";

import { makeArc } from "./phrase-arc";
import { PPQ, VELOCITY_MAX, VELOCITY_MIN, tempoById, timeSigById } from "./taxonomy";
import type { NoteEvent, Phrase } from "./writer";
import { clampToLength } from "./tail-clamp";
import { fillStartFor, patternFor } from "./drum-grammar";

// ------------------------------------------------------------------ drum map
// Only the pads present in the user's map are used (59-62 stay empty).
export const DRUM = {
  kick: 36,
  stick: 37,
  snare: 38,
  clap: 39,
  rim: 40,
  tomLow: 41,
  hhClose: 42,
  tomMidLow: 43,
  hhFoot: 44,
  tomMidLowRim: 45,
  hhOpen: 46,
  tomMid: 47,
  tomMidRim: 48,
  crash1: 49,
  tomHi: 50,
  rideTing: 51,
  rideShaft: 52,
  rideBell: 53,
  tamb: 54,
  crash2: 55,
  cowbell: 56,
  crash3: 57,
  rideTing2: 58,
  congaHi: 63,
  congaLow: 64,
  cabasa: 65,
  egg: 66,
} as const;

const CYMBAL_PITCHES = new Set<number>([DRUM.hhOpen, DRUM.crash1, DRUM.crash2, DRUM.crash3]);

// hi-hats, crashes and rides: trimmed 10 instead of 5
const METAL_PITCHES = new Set<number>([
  DRUM.hhClose,
  DRUM.hhFoot,
  DRUM.hhOpen,
  DRUM.crash1,
  DRUM.crash2,
  DRUM.crash3,
  DRUM.rideTing,
  DRUM.rideShaft,
  DRUM.rideBell,
  DRUM.rideTing2,
]);

// per-percussion level trim (applied after the kit-wide expansion)
const PERC_VEL_OFFSET: Record<number, number> = {
  [DRUM.tamb]: -8,
  [DRUM.cowbell]: -8,
  [DRUM.congaHi]: -8,
  [DRUM.congaLow]: -13,
  [DRUM.cabasa]: -8,
  [DRUM.egg]: -8,
};

// extra contrast for the small percussion, around each pitch's own mean
const PERC_EXPAND: Record<number, number> = {
  [DRUM.hhClose]: 1.35,
  [DRUM.hhFoot]: 1.35,
  [DRUM.tamb]: 1.7,
  [DRUM.cowbell]: 1.35,
  [DRUM.congaHi]: 1.35,
  [DRUM.cabasa]: 1.35,
  [DRUM.egg]: 1.35,
};

// crashes / rides / open hats: loud in this source, so they get an extra trim
// on top of the kit-wide metal trim (hi-hat closed & foot are not included)
const LOUD_METAL = new Set<number>([
  DRUM.hhOpen,
  DRUM.crash1,
  DRUM.crash2,
  DRUM.crash3,
  DRUM.rideTing,
  DRUM.rideShaft,
  DRUM.rideBell,
  DRUM.rideTing2,
]);
const LOUD_METAL_TRIM = -7;


// every pitch >= 60 is folded into the 36-58 range for the drum part
const LOW_RANGE_MAP: Record<number, number> = {
  [DRUM.congaHi]: DRUM.tomHi,
  [DRUM.congaLow]: DRUM.tomLow,
  [DRUM.cabasa]: DRUM.tamb,
  [DRUM.egg]: DRUM.tamb,
};

// ------------------------------------------------------------------ sections

export interface SectionDef {
  id: SectionId;
  cn: string;
  marker: string;
}

export type SectionId = "introA" | "introB" | "main" | "bridge" | "fill" | "chorus" | "outro";

export const DRUM_SECTIONS: SectionDef[] = [
  { id: "introA", cn: "前奏A", marker: "MARK_INTRO_A" },
  { id: "introB", cn: "前奏B", marker: "MARK_INTRO_B" },
  { id: "main", cn: "主奏", marker: "MARK_MAIN" },
  { id: "bridge", cn: "桥段", marker: "MARK_BRIDGE" },
  { id: "fill", cn: "加花", marker: "MARK_FILL" },
  { id: "chorus", cn: "副歌", marker: "MARK_CHORUS" },
  { id: "outro", cn: "尾奏", marker: "MARK_OUTRO" },
];

export interface DrumSpec {
  styleId: string;
  tempoId: number;
  timeSigId: string;
  index: number;
  seed: number;
  bpmOverride?: number;
  density?: DensityMod;
}

export function drumSpecSeed(spec: Omit<DrumSpec, "seed">, salt = 0): number {
  return (
    (hashString(`drum|${spec.styleId}|${spec.tempoId}|${spec.timeSigId}|${spec.index}`) +
      salt * 2654435761) >>>
    0
  );
}

export interface PlanSection {
  id: SectionId;
  cn: string;
  marker: string;
  bars: number; // may be 0.5 for compound intro B
  startTick: number;
  ticks: number;
}

export interface DrumPlan {
  bpm: number;
  barTicks: number;
  beatTicks: number;
  totalBars: number;
  lengthTicks: number;
  sections: PlanSection[];
}

export function drumPlan(spec: DrumSpec): DrumPlan {
  const rng = new Rng(spec.seed);
  const band = tempoById(spec.tempoId);
  const sig = timeSigById(spec.timeSigId);
  const drawnBpm = rng.centeredInt(band.min, band.max);
  const bpm = spec.bpmOverride ?? drawnBpm;

  const beatTicks = sig.den === 8 ? PPQ / 2 : PPQ;
  const barTicks = beatTicks * sig.num;
  const compound = sig.den === 8;
  const pick2or4 = () => (rng.bool(0.65) ? 2 : 4);

  const mainBars = compound ? 2 : pick2or4();
  const bridgeBars = compound ? 2 : pick2or4();
  const chorusBars = compound ? 2 : pick2or4();

  const lengths: Record<SectionId, number> = {
    introA: 1,
    introB: spec.timeSigId === "24" || spec.timeSigId === "34" ? 1 : 0.5,
    main: mainBars,
    bridge: bridgeBars,
    fill: 1,
    chorus: chorusBars,
    outro: 2,
  };

  let tick = 0;
  const sections: PlanSection[] = DRUM_SECTIONS.map((s) => {
    const bars = lengths[s.id];
    const ticks = Math.round(bars * barTicks);
    const entry: PlanSection = {
      id: s.id,
      cn: s.cn,
      marker: s.marker,
      bars,
      startTick: tick,
      ticks,
    };
    tick += ticks;
    return entry;
  });

  const totalBars = sections.reduce((sum, s) => sum + s.bars, 0);
  return { bpm, barTicks, beatTicks, totalBars, lengthTicks: tick, sections };
}

// ------------------------------------------------------------------ grooves

function clampVel(v: number): number {
  return Math.max(VELOCITY_MIN, Math.min(VELOCITY_MAX, Math.round(v)));
}

function backbeats(num: number, den: number): number[] {
  if (den === 8) return [3];
  if (num === 2) return [1];
  if (num === 3) return [1, 2];
  return [1, 3];
}

function kickBeats(num: number, den: number): number[] {
  if (den === 8) return [0, 3];
  if (num === 4) return [0, 2];
  return [0];
}

interface GrooveCfg {
  div: number; // steps per beat
  swing: number; // 0 or ratio of the beat for the swung "and"
  cymPitch: number;
  cymAlt: number; // used in bridge / chorus for colour
  cymSubs: number[]; // which subdivisions carry the cymbal layer
  snarePitch: number;
  ghostPitch: number;
  ghostProb: number;
  kickSyncProb: number;
  accentCym: number;
  /** subdivision used by fill bars (filled in by the density pass) */
  fillDiv?: number;
}

function grooveConfig(styleId: string, den: number): GrooveCfg {
  const compound = den === 8;
  const base: GrooveCfg = {
    div: compound ? 2 : 4,
    swing: 0,
    cymPitch: DRUM.hhClose,
    cymAlt: DRUM.rideTing,
    cymSubs: compound ? [0] : [0, 2],
    snarePitch: DRUM.snare,
    ghostPitch: DRUM.snare,
    ghostProb: 0.08,
    kickSyncProb: 0.25,
    accentCym: 7,
  };
  switch (styleId) {
    case "pop":
      return base;
    case "folk":
      return {
        ...base,
        cymPitch: DRUM.tamb,
        cymAlt: DRUM.tamb,
        snarePitch: DRUM.rim,
        ghostPitch: DRUM.stick,
        ghostProb: 0.05,
        kickSyncProb: 0.15,
      };
    case "rock":
      return { ...base, kickSyncProb: 0.42, ghostProb: 0.1, accentCym: 10 };
    case "funk":
      return {
        ...base,
        cymSubs: compound ? [0, 1] : [0, 1, 2, 3],
        ghostProb: 0.38,
        kickSyncProb: 0.6,
        accentCym: 12,
      };
    case "jazz":
      return {
        ...base,
        div: 2,
        swing: 0.63,
        cymPitch: DRUM.rideTing,
        cymAlt: DRUM.rideShaft,
        cymSubs: [0, 1],
        ghostProb: 0.3,
        kickSyncProb: 0.12,
        accentCym: 6,
      };
    case "blues":
      return {
        ...base,
        div: compound ? 2 : 3,
        cymSubs: compound ? [0] : [0, 2],
        ghostProb: 0.16,
        kickSyncProb: 0.2,
      };
    case "edm":
      return {
        ...base,
        cymSubs: compound ? [0, 1] : [0, 2],
        snarePitch: DRUM.snare, // note 39 (clap) is avoided
        ghostProb: 0.04,
        kickSyncProb: 0.1,
        accentCym: 8,
      };
    case "world":
      return {
        ...base,
        cymPitch: DRUM.cabasa,
        cymAlt: DRUM.cabasa,
        snarePitch: DRUM.rim,
        ghostPitch: DRUM.congaHi,
        ghostProb: 0.2,
        kickSyncProb: 0.3,
      };
    default:
      return base;
  }
}

interface BarArgs {
  styleId: string;
  section: SectionId;
  num: number;
  den: number;
  cfg: GrooveCfg;
  beatTicks: number;
  barTicks: number;
  rng: Rng;
  velBase: number;
  density: number;
  firstBarOfSection: boolean;
  lastBarOfSection: boolean;
  /** index of this bar inside its section, used for two-bar groove variants */
  barIndex?: number;
  /** time-keeping voice decided once per section (no per-bar coin flips) */
  cymVoice?: number;
  /** false for the very first beat of main / bridge / chorus / outro */
  allowFirstBeatCymbal: boolean;

}

const CLAVE_32 = [1, 0, 0, 1, 0, 0, 1, 0, 0, 0, 1, 0, 1, 0, 0, 0];
const BOSSA = [1, 0, 0, 1, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1, 0, 0];

function stepTick(a: BarArgs, step: number): number {
  const { cfg, beatTicks } = a;
  const beat = Math.floor(step / cfg.div);
  const sub = step % cfg.div;
  if (cfg.swing > 0 && cfg.div === 2 && sub === 1) {
    return beat * beatTicks + beatTicks * cfg.swing;
  }
  return beat * beatTicks + (sub * beatTicks) / cfg.div;
}

// ------------------------------------------------------------------- intros
// Intro bars used to share one template, so every file opened the same way.
// They are now drawn from a set of archetypes plus an independent "push"
// (the little figure that hands over to the groove).

type IntroArch =
  | "crash"
  | "space"
  | "hatCount"
  | "stickCount"
  | "perc"
  | "riser"
  | "ride"
  | "kickPulse"
  | "rimGroove";
type IntroPush = "triplet" | "sixteenth" | "toms" | "openHat" | "none";

const INTRO_ARCH: Record<string, IntroArch[]> = {
  pop: ["crash", "hatCount", "stickCount", "space", "perc", "kickPulse", "rimGroove"],
  folk: ["stickCount", "perc", "space", "hatCount", "rimGroove", "kickPulse"],
  rock: ["crash", "crash", "hatCount", "space", "riser", "kickPulse", "rimGroove"],
  funk: ["hatCount", "hatCount", "stickCount", "crash", "space", "kickPulse", "rimGroove"],
  jazz: ["ride", "ride", "stickCount", "space", "rimGroove", "kickPulse"],
  blues: ["stickCount", "ride", "crash", "space", "rimGroove", "kickPulse"],
  edm: ["riser", "space", "hatCount", "riser", "kickPulse", "rimGroove"],
  world: ["perc", "perc", "stickCount", "space", "rimGroove", "kickPulse"],
};

const INTRO_PUSH: Record<string, IntroPush[]> = {
  pop: ["triplet", "sixteenth", "openHat", "none"],
  folk: ["triplet", "none", "openHat"],
  rock: ["sixteenth", "toms", "triplet"],
  funk: ["sixteenth", "sixteenth", "triplet", "none"],
  jazz: ["triplet", "toms", "none"],
  blues: ["triplet", "triplet", "toms"],
  edm: ["openHat", "none", "sixteenth", "none"],
  world: ["toms", "triplet", "none"],
};

function buildIntroBar(a: BarArgs): NoteEvent[] {
  const out: NoteEvent[] = [];
  const { cfg, rng, beatTicks, barTicks, num } = a;
  // Style favourites stay most likely, but any archetype / push can appear so
  // intros across a batch don't all sound alike.
  const ALL_ARCH: IntroArch[] = ["crash", "hatCount", "stickCount", "space", "perc", "kickPulse", "rimGroove"];
  const ALL_PUSH: IntroPush[] = ["triplet", "sixteenth", "toms", "openHat", "none"];
  const arch = rng.bool(0.65) ? rng.pick(INTRO_ARCH[a.styleId] ?? INTRO_ARCH["pop"]!) : rng.pick(ALL_ARCH);
  const push = rng.bool(0.6) ? rng.pick(INTRO_PUSH[a.styleId] ?? INTRO_PUSH["pop"]!) : rng.pick(ALL_PUSH);

  const add = (tick: number, pitch: number, vel: number, dur = 40) => {
    out.push({
      // intro bars stay below note 60
      pitch: LOW_RANGE_MAP[pitch] ?? pitch,
      start: Math.max(0, Math.min(tick, barTicks - 5)),
      duration: dur,
      velocity: clampVel(vel),
    });
  };
  const jit = () => rng.int(0, 6);
  const v = a.velBase + rng.int(-4, 4);

  switch (arch) {
    case "crash":
      add(0, DRUM.crash1, v + 12, 240);
      add(0, DRUM.kick, v + 10);
      for (let b = 1; b < num; b++) {
        add(b * beatTicks + jit(), cfg.cymPitch, v - 6 + rng.int(-3, 3));
      }
      if (num > 2 && rng.bool(0.6)) add(Math.floor(num / 2) * beatTicks, DRUM.stick, v + 4);
      break;

    case "space":
      // sparse in character, but still a followable pulse on every beat
      add(0, rng.bool(0.6) ? DRUM.kick : DRUM.stick, v + 6);
      for (let b = 1; b < num; b++) {
        add(
          b * beatTicks + jit(),
          b === num - 1 ? cfg.cymPitch : DRUM.stick,
          v - 12 + rng.int(-3, 3),
        );
      }
      break;

    case "hatCount": {
      const eighths = rng.bool(0.55);
      const steps = eighths ? num * 2 : num;
      const stepT = barTicks / steps;
      for (let s = 0; s < steps; s++) {
        const strong = s % (eighths ? 2 : 1) === 0;
        add(s * stepT + jit(), cfg.cymPitch, v - (strong ? 4 : 12) + rng.int(-3, 3));
      }
      add(0, DRUM.kick, v + 8);
      break;
    }

    case "stickCount":
      for (let b = 0; b < num; b++) {
        add(b * beatTicks + jit(), DRUM.stick, v + (b === 0 ? 6 : -4) + rng.int(-3, 3));
      }
      if (rng.bool(0.6)) add(0, DRUM.kick, v + 4);
      break;

    case "perc": {
      const voice = rng.pick([DRUM.tamb, DRUM.cabasa, DRUM.egg, DRUM.congaHi]);
      const steps = num * 2;
      const stepT = barTicks / steps;
      for (let s = 0; s < steps; s++) {
        if (s % 2 === 1 && rng.bool(0.15)) continue;
        add(s * stepT + jit(), voice, v - (s % 2 === 0 ? 6 : 14) + rng.int(-3, 3));
      }
      if (rng.bool(0.7)) add(0, DRUM.kick, v + 6);
      if (rng.bool(0.4)) add((num - 1) * beatTicks, DRUM.congaLow, v - 4);
      break;
    }

    case "riser":
      // electronic build: a long cymbal wash plus a rising floor-tom pulse
      add(0, DRUM.crash2, v + 4, barTicks - 20);
      for (let b = 0; b < num; b++) {
        add(b * beatTicks, DRUM.tomLow, v - 14 + b * 5);
      }
      break;

    case "ride": {
      // swung ride/hat-foot intro (jazz, blues)
      for (let b = 0; b < num; b++) {
        add(b * beatTicks + jit(), DRUM.rideTing, v - 4 + rng.int(-3, 3));
        if (b % 2 === 1) {
          add(b * beatTicks + beatTicks * 0.66, DRUM.rideTing, v - 12);
          add(b * beatTicks, DRUM.hhFoot, v - 10);
        }
      }
      break;
    }

    case "kickPulse": {
      // kick-led count-in with a light hat answer on the off-beats
      for (let b = 0; b < num; b++) {
        add(b * beatTicks, DRUM.kick, v + (b === 0 ? 10 : 2) + rng.int(-2, 2));
        if (b < num - 1 && rng.bool(0.6)) {
          add(b * beatTicks + beatTicks / 2 + jit(), cfg.cymPitch, v - 12 + rng.int(-3, 3));
        }
      }
      if (rng.bool(0.5)) add((num - 1) * beatTicks + beatTicks / 2, DRUM.stick, v - 6);
      break;
    }

    case "rimGroove": {
      // rim / side-stick groove: quiet but with a real back-beat shape
      const bb = backbeats(num, a.den);
      for (let b = 0; b < num; b++) {
        if (bb.includes(b)) add(b * beatTicks + jit(), DRUM.rim, v + 4 + rng.int(-2, 2));
        else add(b * beatTicks + jit(), DRUM.stick, v - 8 + rng.int(-3, 3));
        if (rng.bool(0.35)) add(b * beatTicks + beatTicks / 2, DRUM.rim, v - 16);
      }
      add(0, DRUM.kick, v + 6);
      break;
    }
  }

  // ----------------------------------------------------------------- push
  if (a.lastBarOfSection) {
    const last = (num - 1) * beatTicks;
    switch (push) {
      case "triplet": {
        const q = beatTicks / 3;
        for (let i = 0; i < 3; i++) add(last + q * i, DRUM.snare, v - 12 + i * 6);
        break;
      }
      case "sixteenth": {
        const q = beatTicks / 4;
        for (let i = 0; i < 4; i++) add(last + q * i, DRUM.snare, v - 16 + i * 6);
        break;
      }
      case "toms": {
        const q = beatTicks / 2;
        add(last, DRUM.tomHi, v - 6);
        add(last + q, DRUM.tomMid, v - 2);
        if (rng.bool(0.6)) add(last + q * 1.5, DRUM.tomLow, v + 2);
        break;
      }
      case "openHat":
        add(last + beatTicks / 2, DRUM.hhOpen, v - 2, 120);
        break;
      case "none":
        break;
    }
  }

  // ------------------------------------------------- pulse floor (no blanks)
  // Intro bars must always stay countable: any beat with no event at all gets
  // a soft time-keeping hit so the player never loses the pulse.
  const floorVoice =
    a.styleId === "folk" || a.styleId === "world"
      ? DRUM.stick
      : a.styleId === "jazz" || a.styleId === "blues"
        ? DRUM.rideTing
        : cfg.cymPitch;
  for (let b = 0; b < num; b++) {
    const from = b * beatTicks;
    const to = from + beatTicks;
    const busy = out.some((n) => n.start >= from - 6 && n.start < to - 6);
    if (!busy) add(from + jit(), floorVoice, v - 14 + rng.int(-3, 3));
  }

  return out;
}

/**
 * Time-keeping voice for a whole section. Deciding it once (instead of once per
 * bar) keeps a chorus on one cymbal instead of flipping hat / ride every bar.
 */
function sectionCymVoice(styleId: string, section: SectionId, cfg: GrooveCfg, rng: Rng): number {
  if (cfg.cymAlt === cfg.cymPitch) return cfg.cymPitch;
  if (section === "bridge") return cfg.cymAlt;
  if (section !== "chorus") return cfg.cymPitch;
  // chorus: commit to the colour voice with a style-dependent weight
  const altProb: Record<string, number> = {
    pop: 0.7,
    rock: 0.75,
    blues: 0.7,
    folk: 0.5,
    funk: 0.25,
    edm: 0.2,
    jazz: 0.2,
    world: 0.5,
  };
  return rng.bool(altProb[styleId] ?? 0.5) ? cfg.cymAlt : cfg.cymPitch;
}

function buildBar(a: BarArgs): NoteEvent[] {
  const out: NoteEvent[] = [];
  const { cfg, rng } = a;

  const stepsPerBar = a.num * cfg.div;
  const kb = kickBeats(a.num, a.den);
  const bb = backbeats(a.num, a.den);
  const intro = a.section === "introA" || a.section === "introB";

  const add = (tick: number, pitch: number, vel: number, dur = 40) => {
    if (tick < 0.5 && !a.allowFirstBeatCymbal && CYMBAL_PITCHES.has(pitch)) return;
    // micro-timing pocket: cymbals lean early, back-beat snares lay back
    const role: "cymbal" | "snare" | "kick" | "other" = CYMBAL_PITCHES.has(pitch)
      ? "cymbal"
      : pitch === DRUM.snare || pitch === DRUM.rim || pitch === DRUM.clap
        ? "snare"
        : pitch === DRUM.kick
          ? "kick"
          : "other";
    const micro = microTiming(role, a.styleId, a.beatTicks);
    out.push({
      pitch,
      start: Math.max(0, Math.min(tick + micro, a.barTicks - 5)),
      duration: dur,
      velocity: clampVel(vel),
    });
  };
  const jit = (strong: boolean) => (strong ? 0 : rng.int(0, 5));

  // two-bar groove variants: every bar of a section used to be drawn from the
  // same distribution, which reads as "the same bar again". The variant index
  // biases the kick syncopation, the ghost density and the cymbal openings so
  // bars 1/2/3/4 of a section are recognisably different from each other.
  const variant = (a.barIndex ?? 0) % 4;
  const reference =
    a.section === "main" ||
    a.section === "bridge" ||
    a.section === "chorus" ||
    a.section === "outro"
      ? patternFor(a.styleId, a.section, variant, a.num, a.den)
      : null;
  const referenceDiv = a.den === 8 ? 2 : 4;
  const referenceStep = (beat: number, sub: number) =>
    beat * referenceDiv + Math.round((sub / Math.max(1, cfg.div)) * referenceDiv);
  const syncBias = [0.55, 1.3, 0.85, 1.6][variant]!;
  const ghostBias = [0.7, 1.15, 1, 1.5][variant]!;
  const cymDrop = variant === 3 ? 0.28 : variant === 1 ? 0.12 : 0;

  // the time-keeping voice is decided once per section (see sectionCymVoice), so
  // a chorus no longer flips between closed hat and ride from bar to bar
  const cymPitch = a.cymVoice ?? (a.section === "bridge" ? cfg.cymAlt : cfg.cymPitch);
  const rideVoice =
    cymPitch === DRUM.rideTing || cymPitch === DRUM.rideTing2 || cymPitch === DRUM.rideShaft;

  for (let s = 0; s < stepsPerBar; s++) {
    const beat = Math.floor(s / cfg.div);
    const sub = s % cfg.div;
    const onBeat = sub === 0;
    const t = stepTick(a, s);

    // ---------------- cymbal / time-keeping layer
    const refStep = referenceStep(beat, sub);
    const referenceTime = reference?.time.includes(refStep) ?? false;
    const referenceOpen = reference?.open.includes(refStep) ?? false;
    if (reference ? referenceTime : cfg.cymSubs.includes(sub)) {
      const sparse =
        (intro && a.section === "introA" && !onBeat && rng.bool(0.5)) ||
        (!onBeat && cymDrop > 0 && rng.bool(cymDrop));
      if (!sparse) {
        const accent = onBeat ? cfg.accentCym : sub === cfg.div / 2 ? -2 : -9;
        // colour inside the section comes from deliberate accents, not from
        // swapping the voice: a ride marks every two-bar head on its bell
        const bellHead =
          rideVoice &&
          a.section === "chorus" &&
          s === 0 &&
          (a.barIndex ?? 0) % 2 === 0 &&
          !a.firstBarOfSection;
        const voice = referenceOpen ? DRUM.hhOpen : bellHead ? DRUM.rideBell : cymPitch;
        add(
          t + jit(onBeat && s === 0),
          voice,
          a.velBase + accent + (bellHead ? 4 : 0) + rng.int(-3, 3),
          referenceOpen ? 100 : 40,
        );
      }
    }


    // ---------------- kick
    if (reference?.kick.includes(refStep)) {
      const core = onBeat || refStep % referenceDiv === 0;
      add(t + jit(core), DRUM.kick, a.velBase + (core ? 12 : 3) + (refStep === 0 ? 4 : 0));
    } else if (!reference && a.styleId === "edm" && onBeat && a.den === 4) {
      add(t, DRUM.kick, a.velBase + 14);
    } else if (!reference && onBeat && kb.includes(beat)) {
      // intro A is a single sparse bar now: keep beat 1, thin the rest
      const skip = a.section === "introA" && beat !== 0 && rng.bool(0.4);
      if (!skip) add(t, DRUM.kick, a.velBase + 12 + (beat === 0 ? 4 : 0));
    } else if (
      !reference &&
      !onBeat &&
      (sub === Math.floor(cfg.div / 2) || (variant >= 2 && sub === cfg.div - 1)) &&
      rng.bool(cfg.kickSyncProb * a.density * syncBias) &&
      !intro
    ) {
      add(t + jit(false), DRUM.kick, a.velBase + 2);
    }

    // ---------------- snare / backbeat
    const referenceSnare = reference?.snare.includes(refStep) ?? false;
    if (referenceSnare || (!reference && onBeat && bb.includes(beat))) {
      const holdBack = a.section === "introA" && a.num > 2 && beat === bb[0] && rng.bool(0.5);
      if (!holdBack) {
        const primary = referenceSnare || a.num !== 3 || beat === bb[bb.length - 1];
        add(
          t + jit(true),
          intro ? DRUM.stick : cfg.snarePitch,
          a.velBase + (primary ? 15 : 2) + (a.section === "chorus" ? 4 : 0),
        );
      }
    } else if (
      !onBeat &&
      !intro &&
      ((reference?.ghosts?.includes(refStep) && rng.bool(Math.min(0.9, a.density * 0.72))) ||
        (!reference && rng.bool(cfg.ghostProb * a.density * ghostBias)))
    ) {
      add(t + jit(false), cfg.ghostPitch, rng.int(32, 45));
    }

    // ---------------- style colour
    if (a.styleId === "jazz" && onBeat && bb.includes(beat)) {
      add(t, DRUM.hhFoot, a.velBase - 6);
    }
    if (a.styleId === "edm" && sub === Math.floor(cfg.div / 2) && !intro) {
      add(t, DRUM.hhOpen, a.velBase - 4, 90);
    }
    if (a.styleId === "world") {
      const mask = a.styleId === "world" && a.num === 3 ? BOSSA : CLAVE_32;
      const idx = s % mask.length;
      if (mask[idx] === 1) {
        add(t + jit(false), rng.bool(0.6) ? DRUM.congaHi : DRUM.congaLow, a.velBase + 4);
      }
      if (onBeat && beat === 0) add(t, DRUM.cowbell, a.velBase - 2);
      if (!onBeat && rng.bool(0.15)) add(t + jit(false), DRUM.egg, a.velBase - 14);
    }
  }

  // ---------------- crash colour (never on the first beat of a groove section)
  if (a.section === "chorus" && a.firstBarOfSection && a.allowFirstBeatCymbal) {
    add(0, DRUM.crash1, a.velBase + 18, 240);
  }
  // the chorus downbeat is crash-free by rule, so the crash lands on the phrase
  // heads from bar 2 onwards instead of disappearing from the section entirely
  if (a.section === "chorus" && !a.firstBarOfSection && (a.barIndex ?? 0) % 2 === 1) {
    add(0, DRUM.crash1, a.velBase + 14, 240);
  }
  if (a.section === "introA" && a.firstBarOfSection) {
    add(0, DRUM.crash1, a.velBase + 12, 240);
    add(0, DRUM.kick, a.velBase + 10);
  }

  // ---------------- tail decoration so grooves loop with a little push
  const groove = a.section === "main" || a.section === "bridge" || a.section === "chorus";
  if (groove && a.lastBarOfSection) {
    const lastBeat = a.num - 1;
    const half = a.beatTicks / 2;
    if (a.section === "chorus") {
      // chorus closes with a snare push plus an open hat on the way out
      const q = a.beatTicks / 4;
      for (let i = 1; i <= 3; i++) {
        add(lastBeat * a.beatTicks + q * i, cfg.snarePitch, a.velBase - 10 + i * 5);
      }
      add(lastBeat * a.beatTicks, DRUM.crash2, a.velBase + 10, 240);
    } else {
      add(lastBeat * a.beatTicks + half, cfg.snarePitch, a.velBase - 4);
      add(lastBeat * a.beatTicks + half + half / 2, DRUM.tomMid, a.velBase - 2);
      if (rng.bool(0.5)) {
        add(lastBeat * a.beatTicks + half * 1.75, DRUM.tomLow, a.velBase + 2);
      }
    }
  } else if (groove && variant % 2 === 1 && a.num >= 3 && rng.bool(a.section === "chorus" ? 1 : 0.45)) {
    // small two-bar-group marker so a long section keeps moving
    const lastBeat = a.num - 1;
    const half = a.beatTicks / 2;
    if (a.section === "chorus" || rng.bool(0.5)) {
      add(lastBeat * a.beatTicks + half, DRUM.hhOpen, a.velBase - 3, 110);
    } else {
      add(lastBeat * a.beatTicks + half, DRUM.tomMid, a.velBase - 6);
    }
  }

  if (a.section === "introB" || (a.section === "introA" && a.lastBarOfSection)) {
    const lastBeat = a.num - 1;
    const q = a.beatTicks / 4;
    for (let i = 0; i < 3; i++) {
      add(lastBeat * a.beatTicks + q * (i + 1), DRUM.snare, a.velBase - 10 + i * 6);
    }
  }

  return out;
}

type FillShape = "tomDown" | "snareRoll" | "gapped" | "triplet" | "halfBar";

/** Style-weighted pick of a fill archetype. */
function pickFillShape(styleId: string, rng: Rng): FillShape {
  const table: Record<string, FillShape[]> = {
    pop: ["snareRoll", "tomDown", "halfBar", "gapped"],
    folk: ["halfBar", "gapped", "snareRoll"],
    rock: ["tomDown", "snareRoll", "tomDown", "triplet"],
    funk: ["gapped", "snareRoll", "gapped", "halfBar"],
    jazz: ["triplet", "gapped", "halfBar"],
    blues: ["triplet", "snareRoll", "halfBar"],
    edm: ["snareRoll", "halfBar", "gapped"],
    world: ["tomDown", "triplet", "gapped"],
  };
  return rng.pick(table[styleId] ?? ["snareRoll", "tomDown", "gapped"]);
}

function buildFillBar(a: BarArgs): NoteEvent[] {
  const out: NoteEvent[] = [];
  const { cfg, rng } = a;
  const div = cfg.fillDiv ?? (cfg.div === 3 ? 3 : 4);
  const shape = pickFillShape(a.styleId, rng);
  const stepsPerBar = a.num * div;
  const stepTicks = a.beatTicks / div;
  const toms = [DRUM.tomHi, DRUM.tomMid, DRUM.tomMidLow, DRUM.tomLow];
  const micro = microTiming("snare", a.styleId, a.beatTicks);

  out.push({ pitch: DRUM.kick, start: 0, duration: 40, velocity: clampVel(a.velBase + 12) });

  const push = (t: number, pitch: number, vel: number) =>
    out.push({
      pitch,
      start: Math.max(0, Math.min(t + micro, a.barTicks - 5)),
      duration: 40,
      velocity: clampVel(vel),
    });

  // where the fill starts: whole bar, or only the second half ("halfBar")
  const phraseStart = fillStartFor(a.styleId, a.barIndex ?? 0);
  const from = Math.floor(
    stepsPerBar * (shape === "halfBar" ? Math.max(0.5, phraseStart) : phraseStart),
  );
  const trip = shape === "triplet" ? 3 : div;
  const tripTicks = a.beatTicks / trip;

  if (shape === "triplet") {
    for (let s = from; s < a.num * trip; s++) {
      const progress = (s - from) / Math.max(1, a.num * trip - from - 1);
      const voice = s % trip === 0 ? DRUM.snare : rng.bool(0.6) ? DRUM.snare : toms[1]!;
      push(s * tripTicks, voice, a.velBase - 8 + progress * 24 + (s % trip === 0 ? 8 : -6));
    }
    return out;
  }

  for (let s = from; s < stepsPerBar; s++) {
    const t = s * stepTicks + (s === from ? 0 : rng.int(0, 4));
    const progress = (s - from) / Math.max(1, stepsPerBar - from - 1);
    let voice: number;
    if (shape === "tomDown") {
      voice = toms[Math.min(toms.length - 1, Math.floor(progress * toms.length))]!;
      if (s === from) voice = DRUM.snare;
    } else if (shape === "gapped") {
      // funk-style: leave holes, ghost notes between the accents
      if (rng.bool(0.3)) continue;
      voice = rng.bool(0.75) ? DRUM.snare : toms[rng.int(0, 1)]!;
    } else {
      voice = rng.bool(0.8) ? DRUM.snare : toms[0]!;
    }
    const ghost = shape === "gapped" && s % div !== 0 && rng.bool(0.5);
    const accent = s % div === 0 ? 10 : ghost ? -26 : -5;
    push(t, voice, a.velBase - 6 + progress * 22 + accent);
    if (s % div === 0 && rng.bool(shape === "gapped" ? 0.7 : 0.45)) {
      push(t, DRUM.kick, a.velBase + 4);
    }
  }
  return out;
}

// ------------------------------------------------------------------ assembly

const SECTION_DYN: Record<SectionId, { vel: number; density: number }> = {
  introA: { vel: -3, density: 0.55 },
  introB: { vel: -1, density: 0.75 },
  main: { vel: 0, density: 1 },
  bridge: { vel: -2, density: 0.95 },
  fill: { vel: 4, density: 1 },
  chorus: { vel: 9, density: 1.15 },
  outro: { vel: 2, density: 1 },
};

export function generateDrumTrack(spec: DrumSpec): Phrase {
  const plan = drumPlan(spec);
  const sig = timeSigById(spec.timeSigId);
  const rng = new Rng((spec.seed ^ 0x9e3779b9) >>> 0);
  const rawCfg = grooveConfig(spec.styleId, sig.den);
  const dens = densityWith(plan.bpm, sig.den, spec.density);
  const scaledDiv = compoundDiv(scaleDiv(rawCfg.div, dens), sig.den);
  const cfg: GrooveCfg = {
    ...rawCfg,
    div: scaledDiv,
    swing: scaleSwing(rawCfg.swing, dens),
    cymSubs: (() => {
      if (dens.tier >= 3) return [0]; // very fast: cymbal layer on the beat only
      const subs = rawCfg.cymSubs.filter((s) => s < scaledDiv);
      return subs.length ? subs : [0];
    })(),
    ghostProb: ornament(rawCfg.ghostProb, dens),
    kickSyncProb: ornament(rawCfg.kickSyncProb, dens),
    fillDiv: compoundDiv(scaleDiv(rawCfg.div === 3 ? 3 : 4, dens), sig.den),
  };

  const notes: NoteEvent[] = [];
  const markers = plan.sections.map((s) => ({ tick: s.startTick, text: s.marker }));

  // one shared intro bar: intro B is either an exact repeat (2/4, 3/4) or the
  // second half of the very same material (4/4, 6/8)
  const introMaster = buildIntroBar({
    styleId: spec.styleId,
    section: "introA",
    num: sig.num,
    den: sig.den,
    cfg,
    beatTicks: plan.beatTicks,
    barTicks: plan.barTicks,
    rng,
    velBase: 78 + SECTION_DYN.introA.vel,
    density: SECTION_DYN.introA.density,
    firstBarOfSection: true,
    lastBarOfSection: true,
    allowFirstBeatCymbal: true,
  });

  for (const section of plan.sections) {
    const dyn = SECTION_DYN[section.id];
    const velBase = 78 + dyn.vel;
    const wholeBars = Math.max(1, Math.ceil(section.bars));
    const half = section.bars === 0.5;
    const cymVoice = sectionCymVoice(spec.styleId, section.id, cfg, rng);

    const collected: NoteEvent[] = [];
    // phrase arc inside the section: bars breathe instead of repeating flat
    const arc = makeArc(rng, wholeBars, { period: wholeBars >= 4 ? 4 : 2 });

    for (let bar = 0; bar < wholeBars; bar++) {
      const args: BarArgs = {
        styleId: spec.styleId,
        section: section.id,
        num: sig.num,
        den: sig.den,
        cfg,
        beatTicks: plan.beatTicks,
        barTicks: plan.barTicks,
        rng,
        velBase: velBase + arc.velDelta(bar),
        density: dyn.density * (0.85 + 0.3 * arc.energy(bar)),
        firstBarOfSection: bar === 0,
        lastBarOfSection: bar === wholeBars - 1,
        barIndex: bar,
        cymVoice,
        allowFirstBeatCymbal: section.id === "introA" || section.id === "introB" || bar > 0,

      };

      const isOutroTail = section.id === "outro" && bar === wholeBars - 1;
      let barNotes: NoteEvent[];
      if (section.id === "introA" || section.id === "introB") {
        barNotes = introMaster.map((n) => ({ ...n }));
      } else if (section.id === "fill") {
        barNotes = buildFillBar(args);
      } else if (isOutroTail) {
        // mandatory ending: kick + open hi-hat on beat 1, then silence
        barNotes = [
          { pitch: DRUM.kick, start: 0, duration: 60, velocity: clampVel(velBase + 20) },
          {
            pitch: DRUM.hhOpen,
            start: 0,
            duration: plan.beatTicks * 2,
            velocity: clampVel(velBase + 16),
          },
        ];
      } else {
        const tailArgs: BarArgs = {
          ...args,
          lastBarOfSection:
            args.lastBarOfSection || (section.id === "outro" && bar === wholeBars - 2),
        };
        barNotes = buildBar(tailArgs);

        if (section.id === "outro" && bar === wholeBars - 2) {
          barNotes = barNotes.concat(
            buildFillBar({ ...args, velBase: velBase + 2 }).filter(
              (n) => n.start > plan.barTicks / 2,
            ),
          );
        }
      }

      for (const n of barNotes) {
        collected.push({ ...n, start: n.start + bar * plan.barTicks });
      }
    }

    // compound intro B == the second half of an intro-A style bar
    const halfPoint = plan.barTicks / 2;
    for (const n of collected) {
      if (half && n.start < halfPoint) continue;
      const start = section.startTick + n.start - (half ? halfPoint : 0);
      notes.push({ ...n, start: Math.min(start, plan.lengthTicks - 5) });
    }
  }

  notes.sort((a, b) => a.start - b.start || a.pitch - b.pitch);

  // hands are never even: repeated hats/rides/kicks get an alternating cycle
  humanizeNotes(notes, rng, {
    depth: humanizeDepth(spec.styleId) * 0.9,
    lengthTicks: plan.lengthTicks,
    barTicks: plan.barTicks,
    chainGapTicks: plan.beatTicks * 0.85,
    timing: "off",
    durationCouple: 0,
    swell: 4,
  });

  // long-tail safety net: intro/fill keep their pulse floor, the rest of the
  // groove may not exceed the tempo-tier budget for a single bar
  const introEnd = plan.sections
    .filter((s) => s.id === "introA" || s.id === "introB")
    .reduce((m, s) => Math.max(m, s.startTick + s.ticks), 0);
  const fillSection = plan.sections.find((s) => s.id === "fill");
  capDensity(notes, {
    barTicks: plan.barTicks,
    beatTicks: plan.beatTicks,
    maxOnsetsPerBar: Math.round(maxOnsetsPerBar(dens, sig.num, sig.den) * 1.25),
    protect: (n: NoteEvent) =>
      n.start < introEnd ||
      (fillSection != null &&
        n.start >= fillSection.startTick &&
        n.start < fillSection.startTick + fillSection.ticks),
  });

  // percussion one-shots: trim (never drop) same-pitch overlaps
  fixOverlaps(notes, 4, 8, false);

  // dynamic expansion + global level trim: the kit is built from hand-written
  // deltas around velBase, which is far too narrow for a 24 dB source, so the
  // whole kit is expanded around a pivot before the family trim.
  const expand = spec.styleId === "edm" ? 1.25 : 1.65;
  for (const n of notes) {
    const v = expandVelocity(n.velocity, expand, 76);
    const trim = LOUD_METAL.has(n.pitch)
      ? -6 + LOUD_METAL_TRIM
      : METAL_PITCHES.has(n.pitch)
        ? -6
        : -1;
    n.velocity = clampVel(v + trim);
  }

  // per-percussion pass: widen the contrast around each instrument's own mean
  // (tambourine widest), then shift its overall level down.
  const sums = new Map<number, { total: number; count: number }>();
  for (const n of notes) {
    if (!PERC_EXPAND[n.pitch]) continue;
    const e = sums.get(n.pitch) ?? { total: 0, count: 0 };
    e.total += n.velocity;
    e.count += 1;
    sums.set(n.pitch, e);
  }
  for (const n of notes) {
    const amount = PERC_EXPAND[n.pitch];
    const offset = PERC_VEL_OFFSET[n.pitch] ?? 0;
    if (!amount && !offset) continue;
    let v = n.velocity;
    if (amount) {
      const e = sums.get(n.pitch)!;
      v = expandVelocity(v, amount, e.total / e.count);
    }
    n.velocity = clampVel(v + offset);
  }


  // final gate: nothing may sound at or past the closing bar line
  clampToLength(notes, { lengthTicks: plan.lengthTicks });

  return {
    notes,
    pedals: [],
    markers,
    kind: "drum",
    bpm: plan.bpm,
    bars: plan.totalBars,
    ppq: PPQ,
    num: sig.num,
    den: sig.den,
    lengthTicks: plan.lengthTicks,
  };
}

export { VELOCITY_MAX, VELOCITY_MIN };
