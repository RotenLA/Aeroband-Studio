import { EFFECT_PAGES, categoryForPage, fromWireValues, CHAIN_MAX_SLOTS } from '@/config/effects';
import type { DeviceSnapshot } from './protocol/xmos';
export type EditorSyncState = { order:number[]; active:Record<number,string>; params:Record<string,number[]>; bypassed:Record<number,boolean>; bus:[boolean,boolean,boolean] };
/** Apply each confirmed physical slot independently; unsupported/unread rows never erase its neighbours. */
export function reconcileDevice(snapshot:DeviceSnapshot, current:EditorSyncState) {
  const next:EditorSyncState={order:Array.from({length:CHAIN_MAX_SLOTS},(_,i)=>current.order[i] ?? 0),active:{...current.active},params:{...current.params},bypassed:{...current.bypassed},bus:[...current.bus]};
  const warnings:string[]=[];
  const seen=new Set<number>();
  for(const tile of snapshot.tiles) for(const row of tile.slots) {
    const label=`Tile ${tile.tile} Slot ${row.slot}`;
    if(row.unread) {warnings.push(`${label}: 未读到，保留当前`);continue;}
    if(!row.algo) {
      if(tile.tile===0) {next.order[row.slot]=0;next.bypassed[row.slot]=false;}
      else if(row.slot===0 || row.slot===1 || row.slot===2) next.bus[row.slot]=false;
      continue;
    }
    const page=EFFECT_PAGES.find(p=>p.tile===tile.tile && p.algoId===row.algo);
    if(!page || row.values.length<page.knobs.length) {warnings.push(`${label}: 算法 ${row.algo} 或参数不支持，原始数据保留`);continue;}
    if(tile.tile===0) {
      const cat=categoryForPage(page.id);
      if(cat===null || seen.has(cat)) {warnings.push(`${label}: 同类重复效果暂不支持编辑，原始数据保留`);continue;}
      seen.add(cat);next.order[row.slot]=cat;next.active[cat]=page.id;next.bypassed[row.slot]=!row.enabled;
    } else {
      if(page.xmosSlot!==row.slot) {warnings.push(`${label}: 总线映射不支持，保留当前`);continue;}
      if(row.slot===0 || row.slot===1 || row.slot===2) next.bus[row.slot]=row.enabled;
    }
    next.params[page.id]=fromWireValues(tile.tile,row.algo,row.values.slice(0,page.knobs.length));
  }
  while(next.order.length && next.order.at(-1)===0) next.order.pop();
  return {state:next,warnings};
}
/** Official ACC replies echo inst and slot. Parameter bytes and algorithm/enable are separate reads. */
export function parseAccField(slot:number,data:number[],max=255):number|null {
  const value=data[2];
  return data.length===3 && data[0]===0 && data[1]===slot && value!==undefined && value<=max ? value : null;
}
export function parseAccParams(slot:number,data:number[]):number[]|null {
  return data.length>=3 && data[0]===0 && data[1]===slot ? data.slice(2) : null;
}
