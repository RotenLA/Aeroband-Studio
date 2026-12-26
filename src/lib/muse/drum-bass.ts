// Bass companion track for the drum mode.
// Follows the drum arrangement section by section:
//   introA / introB -> silent
//   main / bridge / chorus -> full groove locked to the kick pattern
//   fill -> thinned out, only answers the fill
//   outro -> groove, then one long root note on the final downbeat
// C7 only, range hard-clamped to 46..64, root centred on 48 (C3).

import { tierVelocity } from "./accent";
import type { DensityMod } from "./density";

import { compoundDiv, densityWith, legato, maxOnsetsPerBar, ornament, pulseBpm, scaleDiv, scaleSwing } from "./density";
import { DRUM, type DrumPlan, type SectionId } from "./drums";
import { capDensity, fixOverlaps, humanizeDepth, humanizeNotes } from "./humanize";
import { Rng, hashString } from "./rng";
import { PPQ, VELOCITY_MAX, VELOCITY_MIN, timeSigById } from "./taxonomy";
import type { NoteEvent, Phrase } from "./writer";
import { clampToLength } from "./tail-clamp";

export const BASS_RANGE_MIN = 46;
export const BASS_RANGE_MAX = 64;
export const BASS_ROOT = 48;

const THIRD = 52;
const FIFTH = 55;
const SEVENTH = [46, 58];
const HIGH = [60, 64];
const POOL = [46, 48, 52, 55, 58, 60, 64];

function inRange(p: number): number {
  return Math.max(BASS_RANGE_MIN, Math.min(BASS_RANGE_MAX, p));
}
function clampVel(v: number): number {
  return Math.max(VELOCITY_MIN, Math.min(VELOCITY_MAX, Math.round(v)));
}

export function drumBassSeed(drumSeed: number): number {
  return (drumSeed ^ hashString("DRUMBASS")) >>> 0;
}

interface Cfg {
  div: number;
  swing: number;
  legato: number;
  humanizeTicks: number;
  ghostProb: number;
  motionProb: number;
  offbeatProb: number; // chance of an extra note on a non-kick weak step
}

function cfgFor(styleId: string, bpm: number): Cfg {
  const base: Cfg = {
    div: 4,
    swing: 0,
    legato: 0.72,
    humanizeTicks: Math.round(Math.max(0, Math.min(8, 6 * (120 / bpm)))),
    ghostProb: 0.1,
    motionProb: 0.28,
    offbeatProb: 0.18,
  };
  switch (styleId) {
    case "pop":
      return { ...base, legato: 0.8, offbeatProb: 0.22 };
    case "folk":
      return { ...base, div: 2, legato: 0.85, ghostProb: 0.05, motionProb: 0.22, offbeatProb: 0.12 };
    case "rock":
      return { ...base, div: 2, legato: 0.68, ghostProb: 0.1, motionProb: 0.2, offbeatProb: 0.9 };
    case "funk":
      return {
        ...base,
        legato: 0.34,
        ghostProb: 0.5,
        motionProb: 0.5,
        offbeatProb: 0.4,
        humanizeTicks: Math.min(4, base.humanizeTicks),
      };
    case "jazz":
      return {
        ...base,
        div: 1,
        swing: bpm >= 160 ? 0.58 : 0.63,
        legato: 0.9,
        ghostProb: 0.12,
        motionProb: 0.85,
        offbeatProb: 1,
      };
    case "blues":
      return { ...base, div: 3, legato: 0.6, ghostProb: 0.16, motionProb: 0.55, offbeatProb: 0.35 };
    case "edm":
      return {
        ...base,
        legato: 0.5,
        humanizeTicks: 0,
        ghostProb: 0.06,
        motionProb: 0.18,
        offbeatProb: 0.3,
      };
    case "world":
      return { ...base, legato: 0.55, ghostProb: 0.3, motionProb: 0.42, offbeatProb: 0.3 };
    default:
      return base;
  }
}

function beatWeight(beatIndex: number, num: number, den: number): number {
  if (den === 8) {
    const inGroup = beatIndex % 3;
    if (inGroup === 0) return beatIndex < 3 ? 1 : 0.9;
    return inGroup === 2 ? 0.7 : 0.62;
  }
  if (num === 2) return beatIndex === 0 ? 1 : 0.78;
  if (num === 3) return beatIndex === 0 ? 1 : 0.72;
  return [1, 0.7, 0.88, 0.72][beatIndex] ?? 0.72;
}

const SECTION_VEL: Partial<Record<SectionId, number>> = {
  main: 0,
  bridge: -3,
  fill: -2,
  chorus: 7,
  outro: 2,
};

interface Onset {
  tick: number;
  weight: number;
  ghost: boolean;
  onKick: boolean;
  barHead: boolean;
  section: SectionId;
}


export interface DrumBassSpec {
  styleId: string;
  seed: number;
  plan: DrumPlan;
  timeSigId: string;
  drumNotes: NoteEvent[];
  density?: DensityMod;
}

export function generateDrumBass(spec: DrumBassSpec): Phrase {
  const rng = new Rng(spec.seed);
  const sig = timeSigById(spec.timeSigId);
  const { plan } = spec;
  const raw = cfgFor(spec.styleId, plan.bpm);
  const dens = densityWith(plan.bpm, sig.den, spec.density);
  const cfg: Cfg = {
    ...raw,
    div: scaleDiv(raw.div, dens, true),
    swing: scaleSwing(raw.swing, dens),
    legato: legato(raw.legato, dens),
    ghostProb: ornament(raw.ghostProb, dens),
    motionProb: ornament(raw.motionProb, dens),
    offbeatProb: ornament(raw.offbeatProb, dens),
  };
  const div = compoundDiv(cfg.div, sig.den);

  const stepTicks = plan.beatTicks / div;
  const stepsPerBar = sig.num * div;

  const kickTicks = spec.drumNotes.filter((n) => n.pitch === DRUM.kick).map((n) => n.start);
  const nearKick = (tick: number) =>
    kickTicks.some((k) => Math.abs(k - tick) <= Math.max(6, stepTicks * 0.4));

  const onsets: Onset[] = [];
  let outroLongNote: { tick: number; duration: number } | null = null;

  for (const section of plan.sections) {
    if (section.id === "introA" || section.id === "introB") continue;
    const wholeBars = Math.max(1, Math.round(section.bars));

    for (let bar = 0; bar < wholeBars; bar++) {
      const barStart = section.startTick + bar * plan.barTicks;
      const isOutroTail = section.id === "outro" && bar === wholeBars - 1;

      if (isOutroTail) {
        // final hit: kick + open hi-hat -> one long root note
        const dur = plan.barTicks * rng.float(0.3, 0.7);
        outroLongNote = { tick: barStart, duration: Math.round(dur) };
        continue;
      }

      const thin = section.id === "fill";



      for (let s = 0; s < stepsPerBar; s++) {

        const beatIndex = Math.floor(s / div);
        const sub = s % div;
        const onBeat = sub === 0;
        let tick = barStart + s * stepTicks;
        if (cfg.swing > 0 && div === 2 && sub === 1) {
          tick = barStart + beatIndex * plan.beatTicks + plan.beatTicks * cfg.swing;
        }
        const w = beatWeight(beatIndex, sig.num, sig.den);
        const weight = onBeat ? w : w * (sub === Math.floor(div / 2) ? 0.84 : 0.74);
        const barHead = s === 0;
        const kick = nearKick(tick);

        let on = false;
        let ghost = false;

        if (thin) {
          // fill bar: bar head plus a short answer in the back half
          on = barHead || (s >= stepsPerBar - 2 && rng.bool(0.6));
        } else if (barHead || kick) {
          on = true;
        } else if (onBeat) {
          on = rng.bool(spec.styleId === "jazz" ? 1 : 0.55);
        } else if (rng.bool(cfg.offbeatProb)) {
          on = true;
        } else if (rng.bool(cfg.ghostProb)) {
          on = true;
          ghost = true;
        }

        if (!on) continue;
        if (ghost && barHead) continue;
        // ghosts may sit on the 32nd between two steps ("scrub" feel)
        if (ghost && stepTicks >= PPQ / 4 && rng.bool(0.5)) tick += stepTicks / 2;
        onsets.push({ tick, weight, ghost, onKick: kick, barHead, section: section.id });
      }
    }
  }

  onsets.sort((a, b) => a.tick - b.tick);

  // ------------------------------------------------------------------- notes
  const notes: NoteEvent[] = [];
  // tiered dynamics: the onset weight is mapped onto the four velocity bands
  // (see accent.ts) instead of a flat floor + span ramp
  const octaveTaste = rng.float(0.12, 0.3);
  let prev = BASS_ROOT;

  for (let i = 0; i < onsets.length; i++) {
    const o = onsets[i]!;
    const nextTick = onsets[i + 1]?.tick ?? outroLongNote?.tick ?? plan.lengthTicks;
    const gap = Math.max(24, nextTick - o.tick);
    const jitter = cfg.humanizeTicks > 0 ? Math.round(rng.float(0, cfg.humanizeTicks)) : 0;
    const start = Math.min(o.tick + jitter, plan.lengthTicks - 8);

    // ------------------------------------------------------------- pitch
    let pitch: number;
    const chorusLift = o.section === "chorus" ? 0.18 : 0;
    if (o.ghost) {
      pitch = rng.bool(0.75) ? BASS_ROOT : 46;
    } else if (o.barHead || (o.onKick && o.weight > 0.85)) {
      pitch = BASS_ROOT;
    } else if (spec.styleId === "jazz") {
      pitch = rng.bool(0.3) ? BASS_ROOT : rng.pick(POOL.filter((p) => p !== prev));
    } else if (o.onKick) {
      pitch = rng.bool(0.72) ? BASS_ROOT : FIFTH;
    } else if (rng.bool(cfg.motionProb + chorusLift)) {
      pitch = rng.bool(octaveTaste + chorusLift)
        ? rng.pick(HIGH)
        : rng.pick([THIRD, FIFTH, ...SEVENTH, BASS_ROOT]);
    } else {
      pitch = BASS_ROOT;
    }
    pitch = inRange(pitch);
    prev = pitch;

    // ---------------------------------------------------------- velocity
    let vel = tierVelocity(o.weight * 1.12);
    vel += SECTION_VEL[o.section] ?? 0;
    if (o.barHead) vel += 7;
    if (o.onKick && !o.ghost) vel += 8;
    if (spec.styleId === "funk" && !o.ghost && o.weight < 0.85) vel += 6;
    if (spec.styleId === "edm") vel = o.weight > 0.85 ? 98 : 62;
    vel += rng.float(-3, 3);
    if (o.ghost) vel = rng.int(24, 40);

    // ---------------------------------------------------------- duration
    let duration: number;
    if (o.ghost) {
      // 32nd-note "dead" note: short enough to read as pitchless
      duration = Math.max(20, Math.min(PPQ / 8, stepTicks * 0.75, gap * 0.7));
    } else {
      duration = Math.max(45, gap * cfg.legato);
    }
    duration = Math.min(duration, plan.lengthTicks - start - 2);

    if (duration <= 4) continue;

    notes.push({ pitch, start, duration, velocity: clampVel(vel) });
  }

  if (outroLongNote) {
    notes.push({
      pitch: BASS_ROOT,
      start: outroLongNote.tick,
      duration: Math.min(outroLongNote.duration, plan.lengthTicks - outroLongNote.tick - 2),
      velocity: clampVel(96),
    });
  }

  notes.sort((a, b) => a.start - b.start || a.pitch - b.pitch);

  humanizeNotes(notes, rng, {
    depth: humanizeDepth(spec.styleId),
    lengthTicks: plan.lengthTicks,
    barTicks: plan.barTicks,
    chainGapTicks: stepTicks * 1.6,
    maxShiftTicks: spec.styleId === "edm" ? 0 : Math.max(2, cfg.humanizeTicks),
    timing: "all",
    durationCouple: 0.22,
    clipProb: spec.styleId === "funk" || spec.styleId === "pop" ? 0.55 : 0.3,
    swell: 5,
    protect: (n: NoteEvent) => outroLongNote != null && n.start === outroLongNote.tick,
  });

  // long-tail safety net: keep any single bar inside the tempo tier budget
  capDensity(notes, {
    barTicks: plan.barTicks,
    beatTicks: plan.beatTicks,
    maxOnsetsPerBar: maxOnsetsPerBar(dens, sig.num, sig.den),
    protect: (n: NoteEvent) => outroLongNote != null && n.start === outroLongNote.tick,
  });

  // no same-pitch overlap: a new attack must never be cut by an old note-off
  fixOverlaps(notes, 12, 15);

  // global level trim: shift the whole dynamic curve down, contrast preserved
  const BASS_VEL_OFFSET = -10;
  for (const n of notes) n.velocity = clampVel(n.velocity + BASS_VEL_OFFSET);


  // final gate: nothing may sound at or past the closing bar line
  clampToLength(notes, { lengthTicks: plan.lengthTicks });

  return {
    notes,
    pedals: [],
    kind: "bass",
    bpm: plan.bpm,
    bars: plan.totalBars,
    ppq: PPQ,
    num: sig.num,
    den: sig.den,
    lengthTicks: plan.lengthTicks,
  };
}
