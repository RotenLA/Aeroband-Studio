import { ALL_PAGES } from '@/components/EffectTab';
import { getAlgoModelPageIds } from '@/config/categories';
import { GAIN_IDS, MUTE_IDS } from '@/lib/protocol/xmos';
export const DISCONNECT_MS = 1500;
/** Fresh control-surface values only; resetting never writes to the guitar. */
export function offlineState() {
  const active: Record<number, string> = {};
  for (const id of [1, 2, 8]) { const page = getAlgoModelPageIds(id)[0]; if (page) active[id] = page; }
  return {
    order: [] as number[], active,
    params: Object.fromEntries(ALL_PAGES.map(p => [p.id, p.knobs.map(k => k.initial)])),
    bypassed: {} as Record<number, boolean>, bus: [false, false, false] as [boolean, boolean, boolean],
    timbre: null, bpm: 120, selected: 0,
    pedal: { capo: 0, mode: 0, slot: 1, drum: false, dual: false },
    io: { gains: Object.fromEntries(Object.keys(GAIN_IDS).map(k => [k, 127])), mutes: Object.fromEntries(Object.keys(MUTE_IDS).map(k => [k, false])) },
  };
}
