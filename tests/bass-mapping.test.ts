import { afterEach, expect, spyOn, test } from 'bun:test';
import { A9_PITCHES, mapBassPitch, nearestAllowed, nearestRootShift } from '../src/lib/bassMapping';
import { DRUM_DISCS, DrumEngine } from '../src/lib/drumEngine';
import { canUseBass } from '../src/lib/chordTrack';
import { barBeats } from '../src/lib/drumPlayback';
let engine: DrumEngine | null = null;
let clock: ReturnType<typeof spyOn> | null = null;
afterEach(() => { engine?.halt(); clock?.mockRestore(); });
const cm7 = { letter: 0, acc: 0, attr: 5 };
test('root shifts use [-6,+5]: D to A is -5, A to C is +3, A stays put', () => {
 expect(nearestRootShift(2,9)).toBe(-5); expect(nearestRootShift(9,0)).toBe(3); expect(nearestRootShift(9,9)).toBe(0);
 for(let a=0;a<12;a++)for(let b=0;b<12;b++){const d=nearestRootShift(a,b);expect(d).toBeGreaterThanOrEqual(-6);expect(d).toBeLessThanOrEqual(5);expect((a+d+12)%12).toBe(b);}
});
test('A9 is A C# E G B, nearest-note ties go downward', () => {
 expect(A9_PITCHES).toEqual([9,1,4,7,11]);expect(nearestAllowed(48,A9_PITCHES)).toBe(47);
});
test('Cm7 maps A root to C and excludes ninth D', () => {
 expect(mapBassPitch(45,45,cm7)).toBe(48);expect(mapBassPitch(47,47,cm7)).toBe(51);
 for(const n of A9_PITCHES){expect([0,3,7,10]).toContain(mapBassPitch(36+n,36+n,cm7)%12);}
});
test('slide-in group moves by its target and preserves semitone intervals', () => {
 const mapped=[45,46,47].map(n=>mapBassPitch(n,47,cm7));expect(mapped).toEqual([49,50,51]);
});
test('slide-out group moves by its first note and preserves departure intervals', () => {
 expect([45,44,43].map(n=>mapBassPitch(n,45,cm7))).toEqual([48,47,46]);
});
test('every disc has same-length bass sections, and intro/fill preserve rests', () => {
 let rests=0;
 for(const d of DRUM_DISCS.flat()) {const bass=d.tracks?.[1];expect(bass?.channel).toBe(10);
 for(const key of ['introA','introB','verse','chorus','bridge','fill','outro'] as const){const sec=bass!.sections[key];expect(sec.beats).toBe(d.sections[key].beats);for(const n of sec.notes){expect(n[3]).toBeGreaterThan(0);expect(n[0]).toBeLessThan(sec.beats*480);expect(A9_PITCHES).toContain((n[4]??n[1])%12);}if((key==='introA'||key==='fill')&&(sec.notes[0]?.[0]??0)>0)rests++;}
 }expect(rests).toBeGreaterThan(0);
});
test('bass outro final bar root releases at Foot44 or sixteenth before end', () => {
 for(const d of DRUM_DISCS.flat()){const bar=barBeats(d.ts);const notes=d.tracks![1]!.sections.outro.notes;const endnotes=notes.filter(n=>n[0]>=bar*480);const foot=d.sections.outro.notes.filter(n=>n[1]===44&&n[0]>=bar*480).map(n=>n[0]);const end=Math.min(2*bar*480-120,...foot);
 if(end>bar*480){expect(endnotes).toHaveLength(1);expect(endnotes[0]![1]).toBe(45);expect(endnotes[0]![0]+endnotes[0]![3]!).toBe(Math.round(end));}else expect(endnotes).toHaveLength(0);}
});
function setup(){let now=1000;clock=spyOn(performance,'now').mockImplementation(()=>now);const e=new DrumEngine();engine=e;const sent:number[][]=[];e.setOutput(d=>sent.push(d));e.setTempoLocked(true);e.setBpm(120);return {e,sent,time:(t:number)=>{now=t;e.setBpm(120);}};}
test('bass off suppresses bass, enabled sends CH8 CC0=0 PG82 and duration note-offs', () => {
 const {e,sent,time}=setup();e.pedal(2);time(2000);expect(sent.some(d=>d[0]===0x97)).toBe(false);e.halt();sent.length=0;e.setBass(true);e.pedal(2);time(3000);expect(sent).toContainEqual([0xb7,0,0]);expect(sent).toContainEqual([0xc7,82]);expect(sent).toContainEqual([0xb7,126,1]);expect(sent.some(d=>d[0]===0x97)).toBe(true);time(4000);expect(sent.some(d=>d[0]===0x87)).toBe(true);
});
test('Break fixed Note8 velocity70 ignores chord offset and has note-off', () => {
 const {e,sent,time}=setup();e.setBass(true);e.setChordTrack(Array.from({length:8},()=>[cm7]),[4,4]);e.pedal(2);time(1600);e.pedal(4);sent.length=0;time(2001);expect(sent.filter(d=>d[0]===0x97)).toEqual([[0x97,8,70]]);time(2300);expect(sent).toContainEqual([0x87,8,0]);e.pedal(4);expect(e.getSnapshot().section).toBe('fill');
});
test('bass channel can be selected from 1 to 16 and releases old channel', () => {
 const {e,sent}=setup();e.setBass(true,15);expect(sent).toContainEqual([0xbf,0,0]);expect(sent).toContainEqual([0xcf,82]);expect(e.getSnapshot().bassChannel).toBe(15);e.setBass(true,0);expect(sent).toContainEqual([0xbf,123,0]);expect(e.getSnapshot().bassChannel).toBe(0);
});

test('bass only usable disconnected or confirmed manual mode', () => {expect(canUseBass(false,null)).toBe(true);expect(canUseBass(true,0)).toBe(true);for(const mode of [1,2,null])expect(canUseBass(true,mode)).toBe(false);});
