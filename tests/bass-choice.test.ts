import { expect, test, spyOn } from 'bun:test';
import { bassAllowedPitches, mapBassPitch, nearestAllowed } from '../src/lib/bassMapping';
import { DrumEngine, DRUM_DISCS } from '../src/lib/drumEngine';
import { DrumTransport } from '../src/lib/drumPlayback';
const major = [0,2,4,5,7,9,11];
test('Cmaj7 and Cmaj7#11 differ at the fourth: Lydian includes F# not F', () => {
  expect(bassAllowedPitches({letter:0,acc:0,attr:4})).toEqual(major);
  expect(bassAllowedPitches({letter:0,acc:0,attr:22})).toEqual([0,2,4,6,7,9,11]);
});
test('Unique nearest wins before previous context or randomness', () => {
  expect(nearestAllowed(39,[2,5],{previous:41,random:()=>.99})).toBe(38);
  expect(nearestAllowed(38,major,{previous:40,random:()=>.99})).toBe(38);
});
test('Equal-distance candidates prefer previous absolute note, never a farther candidate', () => {
  expect(nearestAllowed(39,major,{previous:38,random:()=>.99})).toBe(38);
  expect(nearestAllowed(39,major,{previous:40,random:()=>0})).toBe(40);
});
test('Without previous or with midpoint previous, exactly 80/20 chooses lower/upper', () => {
  for (const previous of [undefined,39]) {
    const results=Array.from({length:100},(_,i)=>nearestAllowed(39,major,{...(previous===undefined?{}:{previous}),random:()=>i/100}));
    expect(results.filter(n=>n===38)).toHaveLength(80);
    expect(results.filter(n=>n===40)).toHaveLength(20);
  }
});
test('Pitch-class wrap reconstructs neighbouring octave and respects MIDI bounds', () => {
  expect(nearestAllowed(47,[0])).toBe(48);
  expect(nearestAllowed(48,[11])).toBe(47);
  expect(nearestAllowed(0,[11])).toBe(11);
  expect(nearestAllowed(127,[8])).toBe(116);
});
test('Ordinary mapping snaps once; slide members ignore previous note', () => {
  const c={letter:0,acc:0,attr:4};
  expect(mapBassPitch(36,36,c,[],{previous:40,random:()=>0})).toBe(40);
  expect(mapBassPitch(36,38,c,[],{previous:40,random:()=>0})).toBe(38);
  expect(mapBassPitch(36,36,c,[],{gesture:true,previous:40,random:()=>.99})).toBe(38);
});
test('Transport identifies every gesture member including the anchor, not isolated notes', () => {
  const d=DRUM_DISCS[0]![0]!, bass=d.tracks![1]!, original=bass.sections.verse;
  try {
    bass.sections.verse={beats:16,notes:[[0,35,80,500,36,480],[480,36,80,240,36,480],[960,36,80,240,36,960]]};
    const t=new DrumTransport(d,false,'verse');
    expect(t.render(3).filter(e=>e.channel===6).map(e=>e.gesture)).toEqual([true,true,false]);
  } finally {bass.sections.verse=original;}
});
test('Engine passes previous sounding bass note to ordinary notes and clears it on restart', () => {
  let now=1000;const clock=spyOn(performance,'now').mockImplementation(()=>now);
  const random=spyOn(Math,'random').mockReturnValue(.9);
  const d=DRUM_DISCS[0]![0]!, bass=d.tracks![1]!, original=bass.sections.verse;
  const e=new DrumEngine(),sent:number[][]=[];
  try {
    bass.sections.verse={beats:16,notes:[[0,35,80,240,35,0],[480,36,80,240,36,480]]};
    e.setOutput(d=>sent.push(d));e.setBass(true);e.setChordTrack(Array.from({length:8},()=>[{letter:0,acc:0,attr:4}]),[4,4]);e.setTempoLocked(true);e.setBpm(120);e.pedal(2);
    now+=501;e.setBpm(120);
    expect(sent.filter(d=>d[0]===0x96).map(d=>d[1])).toEqual([38,38]);
    e.halt();bass.sections.verse={beats:16,notes:[[0,36,80,240,36,0]]};sent.length=0;e.pedal(2);
    expect(sent.filter(d=>d[0]===0x96).map(d=>d[1])).toEqual([40]);
  } finally {e.halt();bass.sections.verse=original;random.mockRestore();clock.mockRestore();}
});