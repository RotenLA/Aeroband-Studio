import { SLOT_COUNT, slotRead, tryParseSlotRead, xmosParamRead, xmosEnableRead, parseXmosParamRead, parseXmosEnable, type Command, type DeviceSnapshot } from './xmos';
import { parseToneRead } from './guitarSettings';

/** Only the running timbre and five FX slots belong to a tone-change refresh. */
export async function readToneEffects(request: (c: Command) => Promise<Uint8Array>, active: () => boolean): Promise<DeviceSnapshot> {
  const check = () => { if (!active()) throw new Error('音色已变化，取消旧效果回读'); };
  const read = async (c: Command) => {
    check();
    let data: number[] = [];
    try { data = Array.from(await request({...c, read:true, flags:0x40})); }
    catch { check(); }
    check();
    return data;
  };
  const tone = parseToneRead(await read({op:3,cmd:0x21,payload:new Uint8Array([0])}));
  const slots: DeviceSnapshot['tiles'][number]['slots'] = [];
  for (let slot=0; slot<SLOT_COUNT[0]; slot++) {
    const parsed = tryParseSlotRead(0,slot,await read(slotRead(0,slot)))
      ?? parseXmosParamRead(0,slot,await read(xmosParamRead(0,slot)));
    if (!parsed) { slots.push({slot,algo:0,values:[],enabled:false,unread:true}); continue; }
    const on = parsed.algo === 0 ? false : parseXmosEnable(0,slot,await read(xmosEnableRead(0,slot)));
    slots.push({slot,...parsed,enabled:parsed.algo!==0 && on!==false});
  }
  check();
  return {tiles:[{tile:0,slots,algos:slots.map(s=>s.algo)}],gains:{},mutes:{},...(tone ? {tone} : {})};
}