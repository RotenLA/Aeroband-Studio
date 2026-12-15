import {test,expect} from 'bun:test';
import {closeMidiOutput, rememberedMidiPort, rememberMidiPort} from '../src/lib/midiPort';
test('MIDI OUT without clear still releases CC64/123 and closes, never CC120',async()=>{
 const sent:number[][]=[];let closed=0;
 await closeMidiOutput({id:'a',open:async()=>{},close:async()=>{closed++;},send:d=>sent.push(d)});
 expect(closed).toBe(1);expect(sent.length).toBe(32);expect(sent).toContainEqual([0xb9,123,0]);expect(sent.some(d=>d[1]===120)).toBe(false);
});
test('supported clear runs before releases and close',async()=>{
 const order:string[]=[];await closeMidiOutput({id:'a',open:async()=>{},clear:()=>{order.push('clear');},send:()=>{order.push('send');},close:async()=>{order.push('close');}});
 expect(order[0]).toBe('clear');expect(order.at(-1)).toBe('close');
});
test('selection remembers identity without opening and accepts legacy name preference',()=>{
 const store=new Map<string,string>();const previous=Object.getOwnPropertyDescriptor(globalThis,'localStorage');
 Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem:(k:string)=>store.get(k)??null,setItem:(k:string,v:string)=>store.set(k,v)}});
 try {
  const ports=[{id:'a',name:'Synth'},{id:'b',name:'Other'}];rememberMidiPort(ports,'out','b');expect(rememberedMidiPort(ports,'out')).toBe('b');expect(rememberedMidiPort([{id:'new',name:'Other'}],'out')).toBe('new');
  store.set('in','Synth');expect(rememberedMidiPort(ports,'in')).toBe('a');expect(rememberedMidiPort([],'in')).toBe('');
 }finally{if(previous)Object.defineProperty(globalThis,'localStorage',previous);else Reflect.deleteProperty(globalThis,'localStorage');}
});
