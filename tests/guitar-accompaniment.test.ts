import { afterEach, expect, spyOn, test } from 'bun:test';
import { guitarTrack, guitarVoicing, strumNotes } from '../src/lib/guitarAccompaniment';
import { DrumEngine, DRUM_DISCS, discAt } from '../src/lib/drumEngine';
import { DrumTransport } from '../src/lib/drumPlayback';
import { CHORD_ATTRS, chordPiano, MUTE } from '../src/lib/chords';
test('Only Fusion and Funk discs carry guitar, authored source is explicit',()=>{
 for(let style=0;style<DRUM_DISCS.length;style++)for(const d of DRUM_DISCS[style]!) {
  const t=d.tracks?.find(t=>t.channel===8);expect(!!t).toBe(style===5||style===6);
  if(t){expect(t.sections.verse.src).toStartWith('Generated');expect(t.sections.verse.notes.length).toBeGreaterThan(0);expect(t.sections.introA.notes).toEqual([]);}
 }
});
test('All chord types and roots yield physical high-register voicings',()=>{
 for(let letter=0;letter<7;letter++)for(const acc of [0,1,-1])for(let attr=0;attr<CHORD_ATTRS.length;attr++){
  const chord={letter,acc,attr},notes=guitarVoicing(chord),allowed=chordPiano(chord).filter(n=>n!==MUTE);
  expect(notes.length).toBeGreaterThanOrEqual(3);expect(notes.length).toBeLessThanOrEqual(4);
  for(const n of notes){expect(allowed).toContain(n%12);expect(n).toBeGreaterThanOrEqual(55);expect(n).toBeLessThanOrEqual(79);}
 }
});
test('Strums span 20..30ms, reverse sweep, microdynamics stay in the exact layer',()=>{
 const c={letter:5,acc:0,attr:21};
 for(const v of [1,32,33,64,65,127])for(const r of [0,.5,1]){
  const down=strumNotes(c,v,false,()=>r),up=strumNotes(c,v,true,()=>r);
  expect(down.at(-1)!.delayMs).toBe(20+r*10);expect(down[0]!.delayMs).toBe(0);
  expect(up.map(n=>n.note)).toEqual(down.map(n=>n.note).reverse());
  const [lo,hi]=v<=32?[1,32]:v<=64?[33,64]:[65,127];for(const n of down){expect(n.velocity).toBeGreaterThanOrEqual(lo!);expect(n.velocity).toBeLessThanOrEqual(hi!);}
 }
});
test('Guitar follows source clock through FILL, second-bar OUTRO closes on first chord',()=>{
 const d=discAt(6,0)!;const t=new DrumTransport(d,false,'chorus');
 t.render(2.2);t.section_('bridge',2.2);const fill=t.render(3.99).filter(e=>e.guitar);expect(fill.length).toBeGreaterThan(0);expect(fill.every(e=>e.bassSection==='chorus')).toBe(true);
 t.render(4.01);t.stop(6.2);const ending=t.render(12.01).filter(e=>e.guitar&&e.outroRoot);expect(ending).toHaveLength(1);expect(ending[0]!.beat).toBe(8);expect(ending[0]!.position).toBe(0);
 const intro=new DrumTransport(d,false,'introA');intro.stop(.2);expect(intro.render(8.1).filter(e=>e.guitar)).toEqual([]);
});
let engine:DrumEngine|null=null;let clock:ReturnType<typeof spyOn>|null=null;
afterEach(()=>{engine?.halt();engine=null;clock?.mockRestore();clock=null;});
test('Guitar uses index8 program83 and RPN bend range, common release, and cancels on mute',()=>{
 let now=1000;clock=spyOn(performance,'now').mockImplementation(()=>now);const e=new DrumEngine();engine=e;const sent:{d:number[];t:number}[]=[];
 e.setOutput((d,t)=>sent.push({d,t}));e.select(6,0);e.setBass(true);e.pedal(3);
 expect(sent.map(x=>x.d)).toContainEqual([0xc8,83]);expect(sent.map(x=>x.d)).toContainEqual([0xb8,6,2]);expect(sent.map(x=>x.d)).toContainEqual([0xb8,127,0]);
 for(let i=0;i<30;i++){now=1000+i*4;e.setBpm(e.tempo);}
 expect(sent.filter(x=>x.d[0]===0x98).length).toBeGreaterThanOrEqual(3);
 expect(sent.some(x=>x.d[0]===0xe8 && x.d[2]!==64)).toBe(true);expect(sent.at(-1)).toBeDefined();
 e.setBass(false);sent.length=0;now+=100;e.setBpm(e.tempo);expect(sent.some(x=>x.d[0]===0x98)).toBe(false);
 e.halt();for(const cc of [64,123,120])expect(sent.map(x=>x.d)).toContainEqual([0xb8,cc,0]);expect(sent.map(x=>x.d)).toContainEqual([0xe8,0,64]);
});

test('Guitar Break is silent while chord clock continues, resume stays on source grid',()=>{
 const d=discAt(5,0)!,t=new DrumTransport(d,false,'verse');t.render(1.2);t.break_(1.2);t.render(2.6);
 expect(t.render(22.2).filter(e=>e.guitar)).toEqual([]);expect(t.chordBeat).toBeCloseTo(22.2);
 t.break_(22.2);const resumed=t.render(24.1).filter(e=>e.guitar);expect(resumed.length).toBeGreaterThan(0);expect(resumed.every(e=>e.position!>22)).toBe(true);
});
test('One strum releases all strings at the same absolute time',()=>{
 let now=1000;clock=spyOn(performance,'now').mockImplementation(()=>now);const e=new DrumEngine();engine=e;const sent:{d:number[];t:number}[]=[];
 e.setOutput((d,t)=>sent.push({d,t}));e.select(6,0);e.setBass(true);e.pedal(2);sent.length=0;
 for(let i=1;i<=60;i++){now=1000+i*4;e.setBpm(e.tempo);}
 const ons=sent.filter(x=>x.d[0]===0x98),offs=sent.filter(x=>x.d[0]===0x88);
 expect(ons.length).toBeGreaterThanOrEqual(3);const first=ons.slice(0,3);const releases=first.map(n=>offs.find(x=>x.d[1]===n.d[1])?.t);
 expect(releases.every(t=>t!==undefined)).toBe(true);expect(new Set(releases).size).toBe(1);
});
