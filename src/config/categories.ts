// Multi-model algorithm categories where models are mutually exclusive
// (only one model can be ON at a time within the same algo slot).
//
// For these categories, the firmware ON/OFF byte (0 = ON, 255 = OFF) on each
// model page is used to switch between models: turning a new model ON requires
// turning the previously-active model OFF first.
//
// Single-model algos are not listed here — they are always considered "on"
// when their algo ID is in the Tile 1 chain.

import type { EffectPage } from "./effects";
import { EFFECT_PAGES, TILE1_ALGO_PAGES } from "./effects";

// Algo IDs whose model list represents mutually-exclusive type choices.
export const EXCLUSIVE_ALGO_IDS = new Set<number>([
  1, // Amp
  2, // Cab
  8, // Dist
]);

export function isExclusiveAlgo(algoId: number): boolean {
  return EXCLUSIVE_ALGO_IDS.has(algoId);
}

// Find the index of the ON/OFF knob on a given page (or -1 if none).
export function findOnOffKnobIndex(page: EffectPage): number {
  return page.knobs.findIndex((k) => k.map.kind === "onoff");
}

// Get all model page IDs for an algo (in declaration order).
export function getAlgoModelPageIds(algoId: number): string[] {
  return TILE1_ALGO_PAGES[algoId] ?? [];
}

// Get all model EffectPage objects for an algo.
export function getAlgoModelPages(algoId: number): EffectPage[] {
  const ids = getAlgoModelPageIds(algoId);
  const byId = new Map(EFFECT_PAGES.map((p) => [p.id, p]));
  return ids.map((id) => byId.get(id)).filter(Boolean) as EffectPage[];
}

// Algo display name → reused from TILE1_ALGOS, but kept here as fallback.
export function algoDisplayName(algoId: number): string {
  switch (algoId) {
    case 1:
      return "AMP";
    case 2:
      return "CAB";
    case 3:
      return "Comp";
    case 4:
      return "Chorus";
    case 5:
      return "Delay";
    case 6:
      return "EQ";
    case 7:
      return "Reverb";
    case 8:
      return "DIST";
    case 9:
      return "GuitarEQ";
    case 10:
      return "ISP_NG";
    case 11:
      return "Tremolo";
    case 12:
      return "AutoPan";
    default:
      return `Algo ${algoId}`;
  }
}
