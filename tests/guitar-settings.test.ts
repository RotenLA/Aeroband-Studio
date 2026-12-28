import { test, expect } from 'bun:test';
import { guitarSettingsQueries, readGuitarSettings, parseToneRead, parseBpm } from '../src/lib/protocol/guitarSettings';
import { defaultScene, validateScene, sceneSteps } from '../src/lib/guitarScene';
const reply=(c:ReturnType<typeof guitarSettingsQueries>[number]['command'])=>{
 const values:Record<number,number>={0x91:105,0x94:254,0x9D:0,0x97:1,0x9A:0,0xD9:0,0xDC:1,0x11:1,0xB1:1,0xAA:1,0xAC:3,0xAE:127,0xC9:0,0xDF:7};
 return new Uint8Array([...c.payload,values[c.cmd] ?? 0]);
};
test('connection reads all supported global and zone parameters, no OP12 and no SET',()=>{
 const q=guitarSettingsQueries();expect(q).toHaveLength(18);
 expect(q.map(x=>x.command.cmd)).toEqual([0x91,0x94,0x9D,0x97,0x9A,0xD9,0xDC,0x11,0xB1,0xAA,0xAC,0xAA,0xAC,0xAA,0xAC,0xAE,0xC9,0xDF]);
 expect(q.every(x=>x.command.read && x.command.flags===64 && x.command.op===3)).toBe(true);
});
test('zero sensitivity is valid light, not an ACK and does not invent raw curves',async()=>{
 const s=await readGuitarSettings(async c=>reply(c),()=>{});
 expect(s.sensitivity).toBe(0);expect(s.muteEnabled).toBe(true);
 expect('curve' in s).toBe(false);expect(s.musicMode).toBe(0);
});
test('BPM105, signed capo-2, drum and dual reach shared runtime state',async()=>{
 const s=await readGuitarSettings(async c=>reply(c),()=>{});
 expect(s.bpm).toBe(105);expect(s.capo).toBe(-2);expect(s.drum).toBe(true);expect(s.dual).toBe(true);
 expect(s.leftMode).toBe(1);expect(s.rightMode).toBe(0);
});
test('all three tap zones, velocity and MIDI local/channel use complete echoed structures',async()=>{
 const s=await readGuitarSettings(async c=>reply(c),()=>{});
 expect(s.zones).toEqual([{mode:1,sound:3},{mode:1,sound:3},{mode:1,sound:3}]);expect(s.velMax).toBe(127);expect(s.midi).toEqual({local:false,channel:7});
});
test('three failed reads do not prevent later sensitivity and zone synchronization',async()=>{
 let count=0;const s=await readGuitarSettings(async c=>{count++;if(count<=3) throw new Error('timeout');return reply(c);},()=>{});
 expect(count).toBe(19);expect(s.bpm).toBeUndefined();expect(s.sensitivity).toBe(0);expect(s.zones[2]?.sound).toBe(3);
});
test('wrong echoed inst and missing fields preserve current values',async()=>{
 const s=await readGuitarSettings(async c=>c.cmd===0xAA ? new Uint8Array([1,c.payload[1] ?? 0,2]) : c.cmd===0xAC ? new Uint8Array([0]) : reply(c),()=>{});
 expect(s.zones).toEqual([{},{},{}]);expect(s.bpm).toBe(105);
});
test('disconnect cancels remaining reads and rejects the in-flight value',async()=>{
 let active=true,count=0;const s=await readGuitarSettings(async c=>{count++;active=false;return reply(c);},()=>{},()=>active);
 expect(count).toBe(1);expect(s.bpm).toBeUndefined();
});
test('native sensitivity and mute survive scenes without changing stored custom points',()=>{
 const base=defaultScene(),s={...base,sensitivity:0,muteEnabled:true};expect(validateScene(s)).toBe(true);
 expect(sceneSteps(s).filter(s=>s.command?.cmd===0xD8 || s.command?.cmd===0xDB).map(s=>Array.from(s.command?.payload ?? []))).toEqual([[0],[1]]);
 expect(s.curve).toEqual(base.curve);expect(validateScene({...s,sensitivity:3})).toBe(false);
});
test('tone GA000 and BPM u8/u16 concrete regression vectors',()=>{
 expect(parseToneRead([0,71,65,48,48,48])).toBe('GA000');expect(parseToneRead([0])).toBeNull();
 expect(parseBpm([105])).toBe(105);expect(parseBpm([44,1])).toBe(300);expect(parseBpm([0])).toBeNull();
});
