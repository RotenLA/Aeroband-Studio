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
test('4/8-bar loop settings repeat material without resetting continuous chord clock',()=>{
 const tr=new DrumTransport(disc(),false,'verse');tr.setLoopLengths({verse:32,chorus:16,bridge:32});
 expect(tr.render(17.01).some(e=>e.channel===10&&e.beat===17)).toBe(true);expect(tr.chordBeat).toBeCloseTo(17.01);
 tr.render(32.01);expect(tr.chordBeat).toBeCloseTo(32.01);expect(tr.chordSection).toBe('verse');
});
test('spliced OUTRO continues source bass and next bar is single root ending',()=>{
 const tr=new DrumTransport(disc(),false,'chorus');tr.render(1.2);tr.stop(1.2);
 const events=tr.render(8.01).filter(e=>e.channel===10);
 expect(events.filter(e=>!e.outroRoot).map(e=>[e.beat,e.position,e.bassSection])).toEqual([[2,2,'chorus'],[3,3,'chorus']]);
 expect(events.filter(e=>e.outroRoot).map(e=>[e.beat,e.position,e.bassSection,e.duration])).toEqual([[4,0,'chorus',4]]);
 expect(tr.done).toBe(true);
});
test('INTRO to OUTRO remains completely bass silent',()=>{for(const initial of ['introA','introB'] as const){const tr=new DrumTransport(disc(),false,initial);tr.render(.1);tr.stop(.1);expect(tr.render(12).filter(e=>e.channel===10)).toEqual([]);}});
test('final-beat OUTRO waits for full first bar then root on second',()=>{const tr=new DrumTransport(disc(),false,'bridge');tr.render(3.1);tr.stop(3.1);const events=tr.render(12.01).filter(e=>e.channel===10);expect(events.find(e=>e.outroRoot)?.beat).toBe(8);expect(events.filter(e=>!e.outroRoot).map(e=>e.beat)).toEqual([4,5,6,7]);});
test('second-bar Foot shortens ending root only',()=>{const d=disc();d.sections.outro.notes.push([6*480,44,80]);const tr=new DrumTransport(d,false,'verse');tr.stop(0);expect(tr.render(8.1).find(e=>e.outroRoot)?.duration).toBe(2);});
test('drum four-bar cycles leave chord eight-bar timeline at sixth bar',()=>{const tr=new DrumTransport(disc(),false,'verse');tr.render(20.01);expect(tr.chordBeat).toBeCloseTo(20.01);expect(Math.floor(tr.chordBeat/4)%8+1).toBe(6);});
test('explicit same-section restart resets chord timeline after FILL',()=>{const tr=new DrumTransport(disc(),false,'verse');tr.render(17.2);tr.section_('verse',17.2);tr.render(20.01);expect(tr.chordBeat).toBeCloseTo(.01);});
for(const ts of [[4,4],[3,4],[2,4],[6,8]] as [number,number][])test(`spliced ending root uses second bar in ${ts.join('/')}`,()=>{const d=disc();d.ts=ts;const bar=ts[0]*4/ts[1];d.sections.outro.beats=2*bar;const tr=new DrumTransport(d,false,'verse');tr.stop(0);expect(tr.render(2*bar+.01).find(e=>e.outroRoot)?.beat).toBe(bar);});
test('three pages keep independent chords and lengths',()=>{const p=createChordPages();p.verse.length=4;p.verse.bars[0]![0]=null;expect(p.chorus.length).toBe(8);expect(p.chorus.bars[0]![0]).not.toBeNull();expect(p.bridge.bars).not.toBe(p.verse.bars);});
test('initial hardware controls have A toggle, B C D L R empty and F locked tempo',()=>{const a=defaultActions();expect(a.A).toEqual([{type:'drumToggle',number:0}]);for(const id of ['B','C','D','L','R'] as const)expect(a[id]).toEqual([{type:'none'}]);expect(a.F).toEqual([{type:'tapTempo'}]);});

test('Break retains bass clock while silent and resumes at current position',()=>{const tr=new DrumTransport(disc(),false,'chorus');tr.render(1.2);tr.break_(1.2);tr.render(2.1);expect(tr.render(20.1).filter(e=>e.channel===10)).toHaveLength(0);expect(tr.chordBeat).toBeCloseTo(20.1);tr.break_(20.1);const events=tr.render(24.11);expect(events.find(e=>e.channel===10)?.position).toBe(21);expect(tr.chordBeat).toBeCloseTo(24.11);expect(tr.chordSection).toBe('chorus');});
