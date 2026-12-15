import { expect, test, spyOn } from 'bun:test';
import { CHORD_ATTRS, chordPiano, MUTE } from '../src/lib/chords';
import { bassAllowedPitches, mapBassPitch } from '../src/lib/bassMapping';
import { DrumEngine, DRUM_DISCS } from '../src/lib/drumEngine';

const major = [0,2,4,5,7,9,11], dorian = [0,2,3,5,7,9,10], mix = [0,2,4,5,7,9,10];
const expected = [major,dorian,[0,2,3,5,6,8,9,11],[0,2,4,6,8,10],major,dorian,mix,[0,1,3,5,6,8,10],[0,2,3,5,6,8,9,11],[0,2,3,5,7,9,11],mix,mix,mix,mix,major,major,major,dorian,major,major,dorian,mix,[0,2,4,6,7,9,11],dorian,mix];
test('All 25 chord attributes use the confirmed default mode and include their chord tones', () => {
  expect(CHORD_ATTRS).toHaveLength(25);
  for(let attr=0;attr<25;attr++) {
    const c={letter:0,acc:0,attr};
    expect(bassAllowedPitches(c)).toEqual(expected[attr]!);
    for(const n of chordPiano(c).filter(n=>n!==MUTE)) expect(expected[attr]!).toContain(n);
  }
});
test('Cmaj7, Fmaj9, E7 and Am7 use C Major, F Major, E Mixolydian and A Dorian', () => {
  expect(bassAllowedPitches({letter:0,acc:0,attr:4})).toEqual([0,2,4,5,7,9,11]);
  expect(bassAllowedPitches({letter:3,acc:0,attr:19})).toEqual([5,7,9,10,0,2,4]);
  expect(bassAllowedPitches({letter:2,acc:0,attr:6})).toEqual([4,6,8,9,11,1,2]);
  expect(bassAllowedPitches({letter:5,acc:0,attr:5})).toEqual([9,11,0,2,4,6,7]);
});
test('Every note and technique anchor complies at all 12 roots and attributes', () => {
  for(let acc=0;acc<12;acc++) for(let attr=0;attr<25;attr++) {
    const c={letter:0,acc,attr}, allowed=expected[attr]!.map(n=>(n+acc)%12);
    for(let note=24;note<72;note++) for(const anchor of [note-2,note,note+2]) expect(allowed).toContain(mapBassPitch(note,anchor,c)%12);
  }
});
test('All source bass sections exclude Eb for Fmaj7 and Cmaj7, including slide members', () => {
  let approaches=0;
  for(const d of DRUM_DISCS.flat()) for(const key of ['verse','chorus','bridge'] as const) for(const n of d.tracks![1]!.sections[key].notes) {
    const anchor=n[4]??n[1]; if(anchor!==n[1]) approaches++;
    for(const letter of [0,3]) {
      const c={letter,acc:0,attr:4}; const pitch=mapBassPitch(n[1],anchor,c)%12;
      expect(pitch).not.toBe(3); expect(letter===0?major:[5,7,9,10,0,2,4]).toContain(pitch);
    }
  }
  expect(approaches).toBeGreaterThan(0);
});
test('Funk and Fusion transport emit drums, bass and CH8 keys (PG65/66, poly), with no bends', () => {
  let now=1000; const clock=spyOn(performance,'now').mockImplementation(()=>now);
  const engine=new DrumEngine(), sent:number[][]=[];
  try {
    engine.setOutput(d=>sent.push(d)); engine.setBass(true); engine.setTempoLocked(true); engine.setBpm(120);
    for(const style of [5,6]) {
      engine.halt(); engine.select(style,0); sent.length=0; engine.pedal(2);
      for(let i=1;i<=40;i++){now+=100;engine.setBpm(120);}
      expect(sent.some(d=>d[0]===0x96)).toBe(true); expect(sent.some(d=>d[0]===0x99)).toBe(true);
      expect(sent.some(d=>d[0]===0x98)).toBe(true); expect(sent.filter(d=>d[0]===0xE8)).toEqual([]);
      expect(sent.filter(d=>d[0]===0xC8).every(d=>d[1]===64||d[1]===65)).toBe(true);
      expect(sent.filter(d=>d[0]===0x98).every(d=>d[1]!>=45)).toBe(true);
      expect(DRUM_DISCS[style]!.every(d=>d.tracks!.length===3)).toBe(true);
    }
  } finally {engine.halt();clock.mockRestore();}
});