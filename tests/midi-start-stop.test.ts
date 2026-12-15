import { test, expect, spyOn } from 'bun:test';
import { DrumEngine } from '../src/lib/drumEngine';
import { DEFAULT_EXPRESSION, mixedExpressionMessages, createExpressionMix } from '../src/lib/midiExpression';
test('every start initializes full current mixer before first note and respects mute',()=>{
 const e=new DrumEngine(), sent:number[][]=[], mix=createExpressionMix();mix.mute.bass=true;
 const values={...DEFAULT_EXPRESSION,performance:91};e.setOutput(d=>sent.push(d));
 e.onBeforeStart=()=>mixedExpressionMessages(values,mix).forEach(d=>sent.push(d));
 for(let i=0;i<2;i++){sent.length=0;e.pedal(2);expect(sent.slice(0,10)).toEqual(mixedExpressionMessages(values,mix));expect(sent.slice(0,10)).toContainEqual([0xb6,11,0]);e.halt();}
});
test('empty selection prevents playback from main button, preview and pedals',()=>{
 const e=new DrumEngine();e.setOutput(()=>{});e.pedal(2);expect(e.getSnapshot().playing).not.toBeNull();e.select(4,-1);expect(e.getSnapshot().playing).toBeNull();
 e.toggleSelected();e.pedal(2);e.pedal(0);e.preview(4,-1);expect(e.getSnapshot().playing).toBeNull();
 e.select(0,0);e.pedal(2);expect(e.getSnapshot().playing).not.toBeNull();e.halt();
});
test('finish, disable and halt use tracked Note Off plus CC64/123, never CC120',()=>{
 let now=1000;const clock=spyOn(performance,'now').mockImplementation(()=>now);
 const e=new DrumEngine(),sent:number[][]=[];try{
 e.setOutput(d=>sent.push(d));e.setBass(true);e.pedal(2);e.setBass(false);e.halt();
 expect(sent).toContainEqual([0xb6,64,0]);expect(sent).toContainEqual([0xb6,123,0]);expect(sent.some(d=>(d[0]!&0xf0)===0xb0&&d[1]===120)).toBe(false);
 e.setBass(true);e.setTempoLocked(true);e.setBpm(120);e.pedal(2);now+=600;e.stop();now+=20000;e.setBpm(120);expect(e.getSnapshot().playing).toBeNull();expect(sent.some(d=>(d[0]!&0xf0)===0xb0&&d[1]===120)).toBe(false);
 }finally{e.halt();clock.mockRestore();}
});
