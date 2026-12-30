import {test,expect} from 'bun:test';
import {rememberedMidiPort, rememberMidiPort} from '../src/lib/midiPort';
test('selection remembers identity without opening and accepts legacy name preference',()=>{
 const store=new Map<string,string>();const previous=Object.getOwnPropertyDescriptor(globalThis,'localStorage');
 Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem:(k:string)=>store.get(k)??null,setItem:(k:string,v:string)=>store.set(k,v)}});
 try {
  const ports=[{id:'a',name:'Synth'},{id:'b',name:'Other'}];rememberMidiPort(ports,'out','b');expect(rememberedMidiPort(ports,'out')).toBe('b');expect(rememberedMidiPort([{id:'new',name:'Other'}],'out')).toBe('new');
  store.set('in','Synth');expect(rememberedMidiPort(ports,'in')).toBe('a');expect(rememberedMidiPort([],'in')).toBe('');
 }finally{if(previous)Object.defineProperty(globalThis,'localStorage',previous);else Reflect.deleteProperty(globalThis,'localStorage');}
});
