import { test, expect, spyOn } from 'bun:test';
import { defaultSong, songSchema, progressionSchema, songTimeline, songChord, scalePitches, songTempo } from '../src/lib/songbook';
import { mapBassPitch } from '../src/lib/bassMapping';
import { DrumEngine, discAt } from '../src/lib/drumEngine';
import { DrumTransport } from '../src/lib/drumPlayback';
test('Track presets are always eight bars; malformed chords and song marks are rejected',()=>{
 const s=defaultSong();expect(progressionSchema.safeParse({version:1,name:'eight',ts:s.ts,bars:s.sections[0].bars}).success).toBe(true);
 expect(progressionSchema.safeParse({version:1,name:'four',ts:s.ts,bars:s.sections[0].bars.slice(0,4)}).success).toBe(false);
 s.sections[0].marks=[{bar:9,beat:0,kind:'fill'}];expect(songSchema.safeParse(s).success).toBe(false);
});
test('Scale pitch classes match owner workbook and extend Dorian mapping only when song scale adds pitches',()=>{
 expect(scalePitches(0,0)).toEqual([0,2,4,5,7,9,11]);expect(scalePitches(9,2)).toEqual([9,11,0,2,4,5,7]);
 const am={letter:5,acc:0,attr:1};expect(mapBassPitch(47,47,am)).toBe(47);expect(mapBassPitch(47,47,am,scalePitches(9,2))).toBe(47);
 expect(mapBassPitch(35,35,am,scalePitches(9,2))).toBe(47);
});
test('Song speed overrides material unless lock keeps user tempo',()=>{expect(songTempo(false,146,110)).toBe(110);expect(songTempo(true,146,110)).toBe(146);
 const e=new DrumEngine();try{e.setOutput(()=>{});e.setSongMode(defaultSong());e.select(0,1);expect(e.tempo).toBe(110);e.setTempoLocked(true);e.setBpm(146);e.playSong(defaultSong());expect(e.tempo).toBe(146);e.setTempoLocked(false);expect(e.tempo).toBe(110);}finally{e.halt();}
});
test('Song spans preserve exact bar count, fill position and one-cell break',()=>{
 const s=defaultSong();s.sections[0].bars=s.sections[0].bars.slice(0,2);s.sections[0].marks=[{bar:0,beat:2,kind:'fill'},{bar:1,beat:1,kind:'break'}];const spans=songTimeline(s);
 expect(spans.map(x=>[x.key,x.start,x.end,x.silent])).toEqual([['verse',0,2,false],['fill',2,4,false],['verse',4,5,false],['verse',5,6,true],['verse',6,8,false]]);
 const tr=new DrumTransport(discAt(6,0)!,false,'verse');tr.loadSong(spans);tr.render(2.1);expect(tr.section).toBe('fill');tr.render(5.1);expect(tr.section).toBe('break');const notes=tr.render(6.01);expect(notes.some(e=>e.fixed)).toBe(true);expect(tr.section).toBe('verse');expect(tr.chordBeat).toBeCloseTo(6.01);tr.render(8.1);expect(tr.done).toBe(true);
});
test('Automatic section transition resets chords even when section types repeat',()=>{
 const s=defaultSong();s.sections[0].bars=s.sections[0].bars.slice(0,1);s.sections.push({...structuredClone(s.sections[0]),name:'repeat'});
 const tr=new DrumTransport(discAt(6,0)!,false,'verse');tr.loadSong(songTimeline(s));tr.render(4.1);expect(tr.songSection).toBe(1);expect(tr.chordBeat).toBeCloseTo(.1);expect(tr.songPosition).toBeCloseTo(.1);
 expect(songChord(s,1,0)).toEqual(s.sections[1].bars[0][0]);
});
test('Song pedals do not override arrangement; auto playback ends at exact total length',()=>{
 let now=1000;const clock=spyOn(performance,'now').mockImplementation(()=>now);const e=new DrumEngine();try{const s=defaultSong();s.sections[0].bars=s.sections[0].bars.slice(0,1);e.setOutput(()=>{});e.select(6,0);e.setBass(true);e.playSong(s);e.pedal(3);expect(e.getSnapshot().section).toBe('verse');now+=60000/110*4.1;e.setBpm(110);expect(e.getSnapshot().playing).toBeNull();}finally{e.halt();clock.mockRestore();}
});

test('Track presets keep distinct eight-bar MAIN CHORUS BRIDGE and reject shorter pages',()=>{
 const s=defaultSong(),bars=s.sections[0].bars;const chorus=structuredClone(bars);chorus[0][0]={letter:1,acc:0,attr:6};
 const file=progressionSchema.parse({version:1,name:'three',ts:[4,4],bars,pages:{verse:bars,chorus,bridge:bars}});
 expect(file.pages?.chorus[0][0]).not.toEqual(file.pages?.verse[0][0]);expect(progressionSchema.safeParse({...file,pages:{...file.pages,bridge:bars.slice(0,4)}}).success).toBe(false);
});
