import {test,expect} from 'bun:test';
import drums from '../src/data/drumDiscs.json';
import bass from '../src/data/bassSources.json';
test('disc BPM averages explicit participating MIDI source tempos',()=>{
 for(const s of drums.styles)for(const d of s.discs){const all=[...d.tempoSources.drums,...d.tempoSources.bass];expect(d.bpm).toBe(Math.round(all.reduce((a,b)=>a+b,0)/all.length));}
});
test('every bass source uses original MIDI tempo and metre within the thirty BPM window',()=>{
 for(const x of bass){const d=drums.styles[x.style]!.discs[x.disc]!;for(const k of ['verse','chorus','bridge'] as const){const s=x.sources[k];expect(s.tempoOrigin).toBe('MIDI Set Tempo');expect(s.midiPath).toEndWith('.mid');expect(s.selection.tempoDifference).toBeCloseTo(Math.abs(s.bpm-d.sections.verse.sourceBpm),2);expect(s.selection.tempoDifference).toBeLessThanOrEqual(30.01);}}
});
test('progression lines carry roots stated by the original chord file, never estimated ones',()=>{
 const status=new Set(bass.flatMap(x=>(['verse','chorus','bridge'] as const).map(k=>x.sources[k].rootStatus)));
 expect([...status].sort()).toEqual(['estimated_single_chord_not_verified','stated_midchordinfo_bar_aligned']);
 for(const x of bass)for(const k of ['verse','chorus','bridge'] as const){const s=x.sources[k];if(s.rootStatus==='stated_midchordinfo_bar_aligned')for(const h of s.harmony)expect(h.confidence).toBe(1);}
});
