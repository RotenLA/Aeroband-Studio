import { expect, test } from 'bun:test';
import { DrumTransport, type DrumDisc, type SectionKey } from '../src/lib/drumPlayback';
import { createChordPages } from '../src/lib/chordTrack';
import { defaultActions } from '../src/lib/pedal';
const keys: SectionKey[] = ['introA','introB','verse','chorus','bridge','fill','outro'];
function disc(): DrumDisc {
 const sections = Object.fromEntries(keys.map(k => [k,{beats:k === 'outro'?8:k === 'introB'?2:k.startsWith('intro')||k==='fill'?4:16,notes:[[0,36,90]]}])) as DrumDisc['sections'];
 const bass = Object.fromEntries(keys.map((k,i) => [k,{beats:sections[k].beats,notes:Array.from({length:sections[k].beats},(_,j)=>[j*480,45+i,90,200])}])) as DrumDisc['sections'];
 return {name:'test',bpm:120,ts:[4,4],sections,tracks:[{channel:9,sections},{channel:10,sections:bass}]};
}
test('INTRO has no bass or chord cursor; MAIN starts both at zero',()=>{
 const tr=new DrumTransport(disc(),false);expect(tr.render(3.9).filter(e=>e.channel===10)).toHaveLength(0);expect(tr.chordSection).toBeNull();
 const events=tr.render(4.01);expect(events.find(e=>e.channel===10)?.position).toBe(0);expect(tr.chordSection).toBe('verse');
});
test('drum FILL continues the old MAIN bass position then CHORUS resets',()=>{
 const tr=new DrumTransport(disc(),false,'verse');tr.render(1.2);tr.section_('chorus',1.2);
 const events=tr.render(3.9).filter(e=>e.channel===10);expect(events.map(e=>e.note)).toEqual([47,47]);expect(events.map(e=>e.position)).toEqual([2,3]);expect(tr.chordSection).toBe('verse');
 const next=tr.render(4.01).find(e=>e.channel===10);expect(next?.note).toBe(48);expect(next?.position).toBe(0);expect(tr.chordSection).toBe('chorus');
});
test('4/8-bar loop settings repeat material and reset chord clock at loop entry',()=>{
 const tr=new DrumTransport(disc(),false,'verse');tr.setLoopLengths({verse:32,chorus:16,bridge:32});
 expect(tr.render(17.01).some(e=>e.channel===10&&e.beat===17)).toBe(true);expect(tr.chordBeat).toBeCloseTo(17.01);
 tr.render(32.01);expect(tr.chordBeat).toBeCloseTo(.01);expect(tr.chordSection).toBe('verse');
});
test('OUTRO has no bass and stops chord cursor',()=>{const tr=new DrumTransport(disc(),false,'verse');tr.render(1.2);tr.stop(1.2);tr.render(2.01);expect(tr.render(3.9).filter(e=>e.channel===10)).toHaveLength(0);expect(tr.chordSection).toBeNull();});
test('three pages keep independent chords and lengths',()=>{const p=createChordPages();p.verse.length=4;p.verse.bars[0]![0]=null;expect(p.chorus.length).toBe(8);expect(p.chorus.bars[0]![0]).not.toBeNull();expect(p.bridge.bars).not.toBe(p.verse.bars);});
test('initial switches A B L R C are toggle main chorus bridge break, F locked tempo',()=>{const a=defaultActions();for(const [id,n] of [['A',0],['B',2],['L',3],['R',5],['C',4]] as const)expect(a[id]).toEqual([{type:'drumToggle',number:n}]);expect(a.F).toEqual([{type:'tapTempo'}]);});

test('Break resets the held bass clock: resume FILL waits for target loop',()=>{const tr=new DrumTransport(disc(),false,'chorus');tr.render(1.2);tr.break_(1.2);tr.render(2.1);tr.break_(2.1);expect(tr.render(5.9).filter(e=>e.channel===10)).toHaveLength(0);expect(tr.chordSection).toBeNull();const events=tr.render(6.11);expect(events.find(e=>e.channel===10)?.position).toBe(0);expect(tr.chordSection).toBe('chorus');});
