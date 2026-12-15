import { afterEach, beforeEach, expect, spyOn, test } from 'bun:test';
import { A9_PITCHES, mapBassPitch, nearestAllowed, nearestRootShift, harmonicPosition, bassAllowedPitches } from '../src/lib/bassMapping';
import { DRUM_DISCS, DrumEngine } from '../src/lib/drumEngine';
import { canEditChordTrack } from '../src/lib/chordTrack';
import { barBeats } from '../src/lib/drumPlayback';
let engine: DrumEngine | null = null;
let clock: ReturnType<typeof spyOn> | null = null;
let random: ReturnType<typeof spyOn>;
beforeEach(() => { random = spyOn(Math, 'random').mockReturnValue(.5); });
afterEach(() => { engine?.halt(); clock?.mockRestore(); random.mockRestore(); });
const cm7 = { letter: 0, acc: 0, attr: 5 };
test('root shifts use [-6,+5]: D to A is -5, A to C is +3, A stays put', () => {
 expect(nearestRootShift(2,9)).toBe(-5); expect(nearestRootShift(9,0)).toBe(3); expect(nearestRootShift(9,9)).toBe(0);
 for(let a=0;a<12;a++)for(let b=0;b<12;b++){const d=nearestRootShift(a,b);expect(d).toBeGreaterThanOrEqual(-6);expect(d).toBeLessThanOrEqual(5);expect((a+d+12)%12).toBe(b);}
});
test('A9 is A C# E G B, nearest-note ties go downward', () => {
 expect(A9_PITCHES).toEqual([9,1,4,7,11]);expect(nearestAllowed(48,A9_PITCHES)).toBe(47);
});
test('Cm7 maps A root to C and allows Dorian ninth D', () => {
 expect(mapBassPitch(45,45,cm7)).toBe(48);expect(mapBassPitch(47,47,cm7)).toBe(50);
 for(const n of A9_PITCHES){expect([0,2,3,5,7,9,10]).toContain(mapBassPitch(36+n,36+n,cm7)%12);}
});
test('slide-in group keeps anchor shift but corrects chromatic members', () => {
 const mapped=[45,46,47].map(n=>mapBassPitch(n,47,cm7));expect(mapped).toEqual([48,48,50]);
});
test('slide-out anchor stays at root and chromatic departures comply', () => {
 expect([45,44,43].map(n=>mapBassPitch(n,45,cm7))).toEqual([48,46,46]);
});
test('every disc has valid independent 4/8-bar Ax bass loops, and intro/fill preserve rests', () => {
 let rests=0;
 for(const d of DRUM_DISCS.flat()) {const bass=d.tracks?.[1];expect(bass?.channel).toBe(6);
 for(const key of ['introA','introB','verse','chorus','bridge','fill','outro'] as const){const sec=bass!.sections[key];if(['verse','chorus','bridge'].includes(key))expect([4*barBeats(d.ts),8*barBeats(d.ts)]).toContain(sec.beats);else expect(sec.beats).toBe(d.sections[key].beats);for(const n of sec.notes){expect(n[3]).toBeGreaterThan(0);expect(n[0]).toBeLessThan(sec.beats*480);expect(n[2]).toBeGreaterThanOrEqual(1);expect(n[2]).toBeLessThanOrEqual(127);}if((key==='introA'||key==='fill')&&(sec.notes[0]?.[0]??0)>0)rests++;}
 }expect(rests).toBeGreaterThan(0);
});
test('bass outro final bar root releases at Foot44 or full bar end', () => {
 for(const d of DRUM_DISCS.flat()){const bar=barBeats(d.ts);const notes=d.tracks![1]!.sections.outro.notes;const endnotes=notes.filter(n=>n[0]>=bar*480);const foot=d.sections.outro.notes.filter(n=>n[1]===44&&n[0]>=bar*480).map(n=>n[0]);const end=Math.min(2*bar*480,...foot);
 if(end>bar*480){expect(endnotes).toHaveLength(1);expect(endnotes[0]![1]).toBe(45);expect(endnotes[0]![0]+endnotes[0]![3]!).toBe(Math.round(end));}else expect(endnotes).toHaveLength(0);}
});
function setup(){let now=1000;clock=spyOn(performance,'now').mockImplementation(()=>now);const e=new DrumEngine();engine=e;const sent:number[][]=[];e.setOutput(d=>sent.push(d));e.setTempoLocked(true);e.setBpm(120);return {e,sent,time:(t:number)=>{now=t;e.setBpm(120);}};}
test('bass off suppresses bass, enabled sends ch6 CC0=0 PG82 and duration note-offs', () => {
 const {e,sent,time}=setup();e.pedal(2);time(2000);expect(sent.some(d=>d[0]===0x96)).toBe(false);e.halt();sent.length=0;e.setBass(true);e.pedal(2);time(3000);expect(sent).toContainEqual([0xb6,0,0]);expect(sent).toContainEqual([0xc6,82]);expect(sent).toContainEqual([0xb6,126,1]);expect(sent.some(d=>d[0]===0x96)).toBe(true);time(4000);expect(sent.some(d=>d[0]===0x86)).toBe(true);
});
test('Break fixed Note8 velocity70 ignores chord offset and has note-off', () => {
 const {e,sent,time}=setup();e.setBass(true);e.setChordTrack(Array.from({length:8},()=>[cm7]),[4,4]);e.pedal(2);time(1600);e.pedal(4);sent.length=0;time(2001);expect(sent.filter(d=>d[0]===0x96)).toEqual([[0x96,8,70]]);time(2300);expect(sent).toContainEqual([0x86,8,0]);e.pedal(4);time(2501);expect(e.getSnapshot().section).toBe('fill');
});
test('bass channel can be selected from 1 to 16 and releases old channel', () => {
 const {e,sent}=setup();e.setBass(true,15);expect(sent).toContainEqual([0xbf,0,0]);expect(sent).toContainEqual([0xcf,82]);expect(e.getSnapshot().bassChannel).toBe(15);e.setBass(true,0);expect(sent).toContainEqual([0xbf,123,0]);expect(e.getSnapshot().bassChannel).toBe(0);
});

test('chord track only editable disconnected or confirmed manual mode', () => {expect(canEditChordTrack(false,null)).toBe(true);expect(canEditChordTrack(true,0)).toBe(true);for(const mode of [1,2,null])expect(canEditChordTrack(true,mode)).toBe(false);});

test('D7 ordinary and technique notes all use D Mixolydian',()=>{
 const d7={letter:1,acc:0,attr:6};
 for(let n=24;n<72;n++)expect([2,4,6,7,9,11,0]).toContain(mapBassPitch(n,n,d7)%12);
 expect(mapBassPitch(46,46,d7)).toBe(50); // ordinary Bb must not become Eb
 expect(mapBassPitch(46,45,d7)).toBe(50); // Eb approach is corrected to D
});
test('harmonic anticipation covers one sixteenth (120 ticks), not earlier, and wraps at loop end',()=>{
 expect(harmonicPosition(472/480,1)).toBe(1);
 expect(harmonicPosition(360/480,1)).toBe(1);
 expect(harmonicPosition(359/480,1)).toBe(359/480);
 expect(harmonicPosition(1,1)).toBe(1);
 expect(harmonicPosition(31.99,1)).toBe(32);
 for(const cell of [1,1.5]){
  expect(harmonicPosition(cell-120/480,cell)).toBe(cell);
  expect(harmonicPosition(cell-121/480,cell)).toBe(cell-121/480);
 }
});

test('engine changes only upcoming notes to anticipated D7; the earlier C is never re-pitched, only released for the next attack',()=>{
 const d=DRUM_DISCS[0]![0]!;
 const bass=d.tracks![1]!,original=bass.sections.verse;
 bass.sections.verse={beats:16,notes:[[359,45,80,960,45,359],[360,45,80,960,45,360],[480,52,80,240,52,480]]};
 try{
 const {e,sent,time}=setup();e.setBass(true);const pages=Array.from({length:8},()=>[cm7,{letter:1,acc:0,attr:6},null,null]);e.setChordTrack(pages,[4,4]);e.pedal(2);sent.length=0;
 time(1374);expect(sent.filter(x=>x[0]===0x96)).toEqual([[0x96,48,80]]);sent.length=0;
 time(1375);expect(sent.filter(x=>x[0]===0x96)).toEqual([[0x96,50,80]]);expect(sent.filter(x=>x[0]===0x86)).toEqual([[0x86,48,0]]);expect(sent.findIndex(x=>x[0]===0x86)).toBeLessThan(sent.findIndex(x=>x[0]===0x96));
 sent.length=0;time(1501);expect(sent.filter(x=>x[0]===0x96)).toEqual([[0x96,57,80]]);
 }finally{bass.sections.verse=original;}
});

test('held one-touch chord remains live even inside the track anticipation window',()=>{
 const d=DRUM_DISCS[0]![0]!,bass=d.tracks![1]!,original=bass.sections.verse;
 try{
  bass.sections.verse={beats:16,notes:[[360,45,80,120],[480,45,80,120]]};
  const {e,sent,time}=setup();e.setBass(true);
  e.setChordTrack(Array.from({length:8},()=>[cm7,{letter:1,acc:0,attr:6},null,null]),[4,4]);
  e.setLiveChord(true,cm7);e.pedal(2);sent.length=0;
  time(1375);expect(sent.filter(x=>x[0]===0x96)).toEqual([[0x96,48,80]]);
  e.setLiveChord(true,{letter:1,acc:0,attr:6});sent.length=0;
  time(1501);expect(sent.filter(x=>x[0]===0x96)).toEqual([[0x96,50,80]]);
 }finally{bass.sections.verse=original;}
});

test('Folk01 D7 no longer emits Eb in MAIN CHORUS or BRIDGE',()=>{
 const folk=DRUM_DISCS[2]![0]!;
 for(const key of ['verse','chorus','bridge'] as const)for(const n of folk.tracks![1]!.sections[key].notes){
  const mapped=mapBassPitch(n[1],n[4]??n[1],{letter:1,acc:0,attr:6});expect(mapped%12).not.toBe(3);
  if(n[1]===n[4])expect([2,4,6,7,9,11,0]).toContain(mapped%12);
 }
});
test('after root shift, below36 lifts once before snapping; exact36 stays',()=>{
 expect(mapBassPitch(32,32,cm7)).toBe(46); // 32+3=35, lift to47, snap to46
 expect(mapBassPitch(33,33,cm7)).toBe(36);
 expect(mapBassPitch(0,0,cm7)).toBe(15); // one octave, not an octave-folding loop
});
test('low slide-in target and slide-out anchor lift all group notes together',()=>{
 expect([30,31,32].map(n=>mapBassPitch(n,32,cm7))).toEqual([43,45,46]);
 expect([32,31,30].map(n=>mapBassPitch(n,32,cm7))).toEqual([46,45,43]);
 // A low approach does not independently lift when the anchor is already high enough.
 expect([31,33].map(n=>mapBassPitch(n,33,cm7))).toEqual([34,36]);
});
test('delivered bass and explicit low anchors lift before allowed-note snapping',()=>{
 const funk=DRUM_DISCS[6]![11]!;
 let raised=0;
 for(const key of ['verse','chorus','bridge'] as const)for(const n of [...funk.tracks![1]!.sections[key].notes,[0,30,80,120,32,0]]){
  for(let letter=0;letter<7;letter++)for(const acc of [-1,0,1]){
   const chord={letter,acc,attr:6};const root=[0,2,4,5,7,9,11][letter]!+acc;
   const target=(n[4]??n[1])+nearestRootShift(9,(root+12)%12);
   const allowed=[0,2,4,5,7,9,10].map(x=>(x+root+12)%12);
   const before=n[1]+nearestRootShift(9,(root+12)%12)+nearestAllowed(target,allowed)-target;
   expect(mapBassPitch(n[1],n[4]??n[1],chord)).toBe(nearestAllowed(before+(target<36?12:0),allowed));
   if(target<36)raised++;
  }
 }
 expect(raised).toBeGreaterThan(0);
});
