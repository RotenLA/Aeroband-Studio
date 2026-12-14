import {test,expect} from 'bun:test';
import {readToneEffects} from '../src/lib/protocol/toneEffects';
import {reconcileDevice} from '../src/lib/deviceSync';
import type {Command} from '../src/lib/protocol/xmos';

test('tone refresh asks only timbre and FX, not ACC, names, gains or mutes',async()=>{
  const sent:Command[]=[];
  const snapshot=await readToneEffects(async c=>{
    sent.push(c);
    if(c.cmd===0x21) return new Uint8Array([0,71,65,48,48,48]);
    if(c.cmd===0x23) return new Uint8Array([c.payload[0] ?? 0,0]);
    throw new Error('unnecessary request');
  },()=>true);
  expect(sent.map(c=>c.cmd)).toEqual([0x21,...Array(5).fill(0x23)]);
  expect(sent.every(c=>c.read && c.flags===0x40)).toBe(true);
  expect(snapshot.tone).toBe('GA000');
  expect(snapshot.tiles.map(t=>t.tile)).toEqual([0]);
  expect(snapshot.gains).toEqual({});expect(snapshot.mutes).toEqual({});
});

test('tone refresh preserves XMOS fallback and confirmed physical bypass',async()=>{
  const sent:Command[]=[];
  const snapshot=await readToneEffects(async c=>{
    sent.push(c);
    if(c.cmd===0x21) return new Uint8Array([0]);
    if(c.cmd===0x23) return new Uint8Array([0]);
    const slot=c.payload[1] ?? 0;
    if(c.op===4 && c.cmd===2) return new Uint8Array([0,slot,slot===0?20:0,...Array(20).fill(0)]);
    if(c.op===4 && c.cmd===6) return new Uint8Array([0,slot,0]);
    throw new Error('unnecessary request');
  },()=>true);
  const next=reconcileDevice(snapshot,{order:[],active:{},params:{},bypassed:{},bus:[true,false,true]}).state;
  expect(next.order[0]).toBe(7);expect(next.bypassed[0]).toBe(true);
  expect(next.bus).toEqual([true,false,true]);
  expect(sent.filter(c=>c.op===4&&c.cmd===6)).toHaveLength(1);
});

test('new tone cancels obsolete refresh before querying the next slot',async()=>{
  let active=true;const sent:Command[]=[];
  await expect(readToneEffects(async c=>{sent.push(c);active=false;return new Uint8Array([0]);},()=>active)).rejects.toThrow('取消旧效果回读');
  expect(sent).toHaveLength(1);
});