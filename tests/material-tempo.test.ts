import {test,expect} from 'bun:test';
import drums from '../src/data/drumDiscs.json';
import bass from '../src/data/bassSources.json';
test('disc BPM averages explicit participating MIDI source tempos',()=>{
 for(const s of drums.styles)for(const d of s.discs){const all=[...d.tempoSources.drums,...d.tempoSources.bass,...d.tempoSources.keys];expect(d.bpm).toBe(Math.round(all.reduce((a,b)=>a+b,0)/all.length));}
});
test('every bass source uses original MIDI tempo, metre and declared tempo window exceptions',()=>{
 for(const x of bass){const d=drums.styles[x.style]!.discs[x.disc]!;for(const k of ['verse','chorus','bridge'] as const){const s=x.sources[k];expect(s.tempoOrigin).toBe('MIDI Set Tempo');expect(s.midiPath).toEndWith('.mid');expect(s.selection.tempoDifference).toBeCloseTo(Math.abs(s.bpm-d.sections.verse.sourceBpm),2);if(x.style===3&&x.disc===10)expect(s.selection.tempoDifference).toBeLessThanOrEqual(45.01);else expect(s.selection.tempoDifference).toBeLessThanOrEqual(30.01);}}
});
test('fusion04 uses near100 straight parts; funk08 follows swing with near160 parts',()=>{
 for(const [style,disc,tempo,feel] of [[5,3,100,'straight'],[6,7,160,'swing']] as const){const x=bass.find(x=>x.style===style&&x.disc===disc)!;for(const k of ['verse','chorus','bridge'] as const){expect(Math.abs(x.sources[k].bpm-tempo)).toBeLessThanOrEqual(25);expect(x.sources[k].feel).toBe(feel);}}
});
