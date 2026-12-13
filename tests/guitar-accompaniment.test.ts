import { afterEach, expect, spyOn, test } from 'bun:test';
import { guitarTrack, guitarVoicing, strumNotes, guitarEvents, mapGuitarVelocity, GUITAR_OUTPUT_RANGES } from '../src/lib/guitarAccompaniment';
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
test('Base performance maps once into the requested final technique ranges',()=>{
 for(const [layer,lo,hi] of [[0,24,30],[1,56,62],[2,106,120]]){
  expect(mapGuitarVelocity(80,layer!)).toBe(lo!);expect(mapGuitarVelocity(110,layer!)).toBe(hi!);
  expect(mapGuitarVelocity(95,layer!)).toBe(Math.round((lo!+hi!)/2));
  for(let base=80;base<=110;base++)expect(mapGuitarVelocity(base,layer!)).toBeGreaterThanOrEqual(mapGuitarVelocity(base-1,layer!));
 }
});
test('All authored Fusion/Funk strokes and actual strings stay in final ranges',()=>{
 const seen=[new Set<number>(),new Set<number>(),new Set<number>()];
 for(const style of [5,6])for(const d of DRUM_DISCS[style]!){
  const track=d.tracks!.find(t=>t.channel===8)!;
  for(const key of ['verse','chorus','bridge'] as const)for(const n of track.sections[key].notes){
   const layer=n[5] ?? 2, [lo,hi]=GUITAR_OUTPUT_RANGES[layer]!; seen[layer]!.add(n[2]);
   expect(n[2]).toBeGreaterThanOrEqual(lo);expect(n[2]).toBeLessThanOrEqual(hi);
   for(const r of [0,.5,1])for(const x of strumNotes({letter:5,acc:0,attr:21},n[2],false,()=>r)){
    expect(x.velocity).toBeGreaterThanOrEqual(lo);expect(x.velocity).toBeLessThanOrEqual(hi);expect(Math.abs(x.velocity-n[2])).toBeLessThanOrEqual(1);
   }
   if(n[4]===1)expect(n[2]).toBe(120);
  }
 }
 for(const values of seen)expect(values.size).toBeGreaterThan(1);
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
 e.setOutput((d,t)=>sent.push({d,t}));e.select(6,0);e.setBass(true);e.pedal(2);
 for(let i=1;i<=160;i++){now=1000+i*4;e.setBpm(e.tempo);}
 const ons=sent.filter(x=>x.d[0]===0x98),offs=sent.filter(x=>x.d[0]===0x88);
 expect(ons.length).toBeGreaterThanOrEqual(3);const first=ons.slice(0,3);const releases=first.map(n=>offs.find(x=>x.d[1]===n.d[1])?.t);
 expect(releases.every(t=>t!==undefined)).toBe(true);expect(new Set(releases).size).toBe(1);
});

test('Every Funk/Fusion bar leaves space and has sustained/short contrast without cutting its held chord early',()=>{
 for(const style of [5,6])for(const d of DRUM_DISCS[style]!){const t=d.tracks!.find(t=>t.channel===8)!;const bar=d.ts[0]*4/d.ts[1];
  for(const key of ['verse','chorus','bridge'] as const){const ns=t.sections[key].notes;
   for(let b=0;b<t.sections[key].beats/bar;b++){
    const row=ns.filter(n=>n[0]>=b*bar*480&&n[0]<(b+1)*bar*480);
    expect(row.length).toBeGreaterThanOrEqual(3);expect(row.length).toBeLessThanOrEqual(9);
    expect(row.some(n=>n[2]>=65 && n[3]!/480>=Math.min(.65,bar/5))).toBe(true);
    expect(row.some(n=>n[3]!/480<=.28)).toBe(true);
    const longest=Math.max(...row.map(n=>n[3]!)),shortest=Math.min(...row.map(n=>n[3]!));expect(longest/shortest).toBeGreaterThan(3);
    for(let i=0;i<row.length-1;i++)expect(row[i]![0]+row[i]![3]!).toBeLessThan(row[i+1]![0]);
   }
  }
 }
});
test('OUTRO closure keeps its boundary and uses the soft end of final Sustain',()=>{
 const d=discAt(6,0)!,track=d.tracks!.find(t=>t.channel===8)!;
 const es=guitarEvents(track,'verse',0,7.99,8.1,8).filter(e=>e.outroRoot);
 expect(es).toHaveLength(1);expect(es[0]!.beat).toBe(8);expect(es[0]!.velocity).toBe(106);
});
test('Voicings fit actual ordered upper strings within a three-fret reach for every chord',()=>{
 for(let letter=0;letter<7;letter++)for(let attr=0;attr<CHORD_ATTRS.length;attr++){
  const ns=guitarVoicing({letter,acc:0,attr});let fits=false;
  for(let omit=-1;omit<4;omit++){
   const opens=[50,55,59,64].filter((_,i)=>ns.length===4||i!==omit);if(opens.length!==ns.length)continue;
   const frets=ns.map((n,i)=>n-opens[i]!);
   if(frets.every(f=>f>=5&&f<=15)&&Math.max(...frets)-Math.min(...frets)<=3)fits=true;
  }expect(fits).toBe(true);expect(ns.every((n,i)=>!i||n>ns[i-1]!)).toBe(true);
 }
});
test('Voice leading stays chord-correct and avoids a large jump in a common ninth progression',()=>{
 let previous:number[]=[];
 for(const c of [{letter:5,acc:0,attr:21},{letter:1,acc:0,attr:21},{letter:2,acc:0,attr:21}]){
  const ns=guitarVoicing(c,previous);expect(ns.length).toBeGreaterThanOrEqual(3);
  if(previous.length)for(const n of ns)expect(Math.min(...previous.map(p=>Math.abs(n-p)))).toBeLessThanOrEqual(5);
  previous=ns;
 }
});
test('Drum-responsive phrase choice uses the source kick grid rather than a second timing clock',()=>{
 const original=discAt(6,0)!;
 const d={...original,sections:{...original.sections,verse:{...original.sections.verse,beats:4,notes:[[0,36,90],[720,36,90]] as [number,number,number][]}}};
 const t=guitarTrack(d,6,0)!;const attacks=t.sections.verse.notes.filter(n=>n[2]>=65).map(n=>n[0]);
 expect(attacks).toContain(720);expect(attacks).not.toContain(840);
});
