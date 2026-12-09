import {cmdSetSlotEnable,cmdSetSlotClean,cmdSetSlotAlgoSelect,cmdSetAlgoParams} from '../../config/effects';
export function buildTileScript(opts: {
  tile: 0 | 1;
  slotCount: number;
  algoIds: number[];
  enables: boolean[];
  params: { slot: number; algoId: number; values: number[] }[];
  intro?: string;
  outro?: string;
}): string[] {
  const { tile, slotCount, algoIds, enables, params, intro, outro } = opts;
  const out: string[] = [];
  if (intro) out.push(intro);
  for (let s = 0; s < slotCount; s++) out.push(cmdSetSlotEnable(tile, s, false));
  for (let s = 0; s < slotCount; s++) out.push(cmdSetSlotClean(tile, s));
  out.push(cmdSetSlotAlgoSelect(tile, algoIds));
  for (const p of params) out.push(cmdSetAlgoParams(tile, p.slot, p.algoId, p.values));
  for (let s = 0; s < slotCount; s++) out.push(cmdSetSlotEnable(tile, s, !!enables[s]));
  if (outro) out.push(outro);
  return out;
}
