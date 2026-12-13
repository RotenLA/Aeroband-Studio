import { afterEach, expect, spyOn, test } from 'bun:test';
import { DrumTransport, barBeats, type DrumDisc, type SectionKey } from '../src/lib/drumPlayback';
import { DrumEngine } from '../src/lib/drumEngine';
const keys: SectionKey[]=['introA','introB','verse','chorus','bridge','fill','outro'];
function material(ts:[number,number]):DrumDisc {
 const bar=barBeats(ts),unit=4/ts[1];
 const sections=Object.fromEntries(keys.map((k,i)=>{const beats=k==='outro'?2*bar:k==='fill'||k.startsWith('intro')?bar:4*bar;return [k,{beats,notes:Array.from({length:Math.round(beats/unit)},(_,n)=>[n*unit*480,35+i,90])}];})) as DrumDisc['sections'];
 return {name:'grid',bpm:120,ts,sections};
}
for(const ts of [[4,4],[3,4],[2,4],[6,8]] as [number,number][])for(let i=0;i<ts[0];i++)test(`${ts.join('/')} beat ${i+1}: target starts next bar, no extra FILL`,()=>{
 const d=material(ts),bar=barBeats(ts),unit=4/ts[1];
 for(const target of ['verse','chorus','bridge'] as const)for(const fraction of [0,.2,.99]){
  const t=new DrumTransport(d,false,'verse'),at=(i+fraction)*unit;t.render(at);t.section_(target,at);const out=t.render(bar+.01);
  expect(out.filter(e=>e.note===40).map(e=>e.beat)).toEqual(Array.from({length:ts[0]-i-1},(_,n)=>(i+1+n)*unit));
  expect(t.section).toBe(target);expect(out.at(-1)?.beat).toBe(bar);expect(t.chordBeat).toBeCloseTo(.01);
 }
});
test('4/4 third-beat OUTRO splices fourth beat then second-bar root timeline',()=>{const t=new DrumTransport(material([4,4]),false,'chorus');t.render(2.2);t.stop(2.2);const out=t.render(8.1);expect(out.filter(e=>e.note===41).map(e=>e.beat)).toEqual([3,4,5,6,7]);expect(t.cursor).toBe(8);});
test('Break keeps section clock through silent loops, same-section resume does not reset',()=>{const t=new DrumTransport(material([4,4]),false,'verse');t.render(1.2);t.break_(1.2);t.render(2.6);expect(t.render(22.2)).toEqual([]);expect(t.chordBeat).toBeCloseTo(22.2);expect(t.chordSection).toBe('verse');t.break_(22.2);expect(t.render(24.01).map(e=>[e.beat,e.note])).toEqual([[23,40],[24,37]]);expect(t.chordBeat).toBeCloseTo(24.01);});
test('Break last-beat different-section resume skips FILL and resets only at boundary',()=>{const t=new DrumTransport(material([4,4]),false,'verse');t.break_(0);t.render(23.2);t.section_('chorus',23.2);expect(t.render(24.01).map(e=>[e.beat,e.note])).toEqual([[24,38]]);expect(t.chordBeat).toBeCloseTo(.01);});
let engine:DrumEngine|null=null;let clock:ReturnType<typeof spyOn>|null=null;
afterEach(()=>{engine?.halt();engine=null;clock?.mockRestore();clock=null;});
test('BASS disable clears tracked notes and all mono/sustain sound state',()=>{let now=1000;clock=spyOn(performance,'now').mockImplementation(()=>now);const e=new DrumEngine();engine=e;const sent:number[][]=[];e.setOutput(d=>sent.push(d));e.setBass(true);e.pedal(2);sent.length=0;e.setBass(false);expect(sent.some(d=>d[0]===0x86)).toBe(true);for(const cc of [64,123,120])expect(sent).toContainEqual([0xb6,cc,0]);sent.length=0;now+=1000;e.setBpm(e.tempo);expect(sent.some(d=>d[0]===0x96)).toBe(false);});
test('transport finish always clears configured bass even with empty release queue',()=>{const e=new DrumEngine();engine=e;const sent:number[][]=[];e.setOutput(d=>sent.push(d));e.halt();for(const cc of [64,123,120])expect(sent).toContainEqual([0xb6,cc,0]);});
test('natural OUTRO finish clears bass channel',()=>{let now=1000;clock=spyOn(performance,'now').mockImplementation(()=>now);const e=new DrumEngine();engine=e;const sent:number[][]=[];e.setOutput(d=>sent.push(d));e.pedal(2);now+=1.2*60000/e.tempo;e.stop();sent.length=0;now=1000+8.1*60000/e.tempo;e.setBpm(e.tempo);expect(e.getSnapshot().playing).toBeNull();for(const cc of [64,123,120])expect(sent).toContainEqual([0xb6,cc,0]);});

test('Break return resumes ongoing drum cycle rather than restarting MAIN material',()=>{const d=material([4,4]);d.sections.verse.notes=Array.from({length:16},(_,i)=>[i*480,35+i,90]);const t=new DrumTransport(d,false,'verse');t.break_(0);t.render(22.2);t.break_(22.2);expect(t.render(24.01).at(-1)?.note).toBe(43);expect(t.chordBeat).toBeCloseTo(24.01);});
