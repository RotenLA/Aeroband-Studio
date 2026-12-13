/** Authored generative patterns, NOT decoded Scarbee material. One trigger is a complete strum. */
import { chordPiano, MUTE, type Chord } from './chords';
import type { AccompanimentTrack, DrumDisc, LoopKey, SectionKey, DrumEvent } from './drumPlayback';
export const GUITAR_CHANNEL = 8;
export const GUITAR_PROGRAM = 83;
export const GUITAR_LAYERS = [[1,32],[33,64],[65,127]] as const;
// Author performance first; sample selection is a separate, single mapping step.
export const GUITAR_OUTPUT_RANGES = [[24,30],[56,62],[106,120]] as const;
export function mapGuitarVelocity(base: number, technique: number): number {
  const [lo,hi] = GUITAR_OUTPUT_RANGES[technique] ?? GUITAR_OUTPUT_RANGES[2];
  return Math.round(lo + (Math.max(80, Math.min(110, base))-80)/30*(hi-lo));
}
function strokeBaseVelocity(cell: number, accent: boolean): number {
  // One common right-hand grid, independent of the selected sample technique.
  return accent ? 110 : [104,84,94,88,100,82,96,86,106,84,98,90,102,80,94,88][cell] ?? 90;
}
// Authored selected 16th strokes: S = held chord, s = clipped sustain, p/x = sample mute layers.
// Sustains get breathing room rather than being immediately cut by a dead stroke.
const PATTERNS = {
  funk: {
    verse: ['S---xs-p--s-x-s-', 's-xp--S---x-s-p-', '--s-x-S---px--s-', 'S---xp-s--x-p-s-'],
    chorus: ['/---xs-p--S-x-s-', 's-xp--S---x-s-xs', '--S---xs--p-s-xp', 'S---xp-s--x-S---'],
    bridge: ['p-xs--S---x-s-p-', '--S---xp-s--x-s-', 'S---x-p-s--x--s-', 'p-x-S---xp-s--x-'],
  },
  fusion: {
    verse: ['S-----p--s--x---','--S-----x--s--p-','s---x---S-----p-','S-------p--s--x-'],
    chorus: ['/-----x--s--S---','S---p--s----x-s-','--S-----s--p--s-','s--x--S-----p---'],
    bridge: ['S-------p--s----','--s--p--S-----x-','p---S-----s--x--','--S-------p--s--'],
  },
} as const;
/** Choose a whole phrase, never quantize the source bass or move a technique group. */
function phraseScore(row: string, d: DrumDisc, key: LoopKey, barIndex: number, bar: number): number {
  const start=barIndex*bar;
  const drums=d.sections[key].notes;
  const bass=d.tracks?.find(t=>t.channel===6)?.sections[key].notes ?? [];
  let score=0;
  for(let cell=0;cell<16;cell++) {
    const token=row[cell]; if(!token || token==='-')continue;
    const beat=start+cell*bar/16;
    const hits=drums.filter(n=>Math.abs(n[0]/480-beat)<1/96);
    const bassHit=bass.some(n=>Math.abs(n[0]/480-beat)<1/96);
    if(token==='S'||token==='/'||token==='s')score+=hits.some(n=>n[1]===36)?3:bassHit?2:0;
    if(token==='x'||token==='p')score+=hits.some(n=>n[1]===38||n[1]===40)?2:0;
    // A dense bass run leaves the guitar more space, not more competing strokes.
    if(bassHit && (token==='x'||token==='p'))score-=1;
  }
  return score;
}
export function guitarTrack(d: DrumDisc, style: number, disc: number): AccompanimentTrack | null {
  if (style !== 5 && style !== 6) return null;
  const patterns = style === 6 ? PATTERNS.funk : PATTERNS.fusion;
  const bar = d.ts[0]*4/d.ts[1];
  const sections: AccompanimentTrack['sections'] = { ...d.sections };
  for (const key of ['introA','introB','verse','chorus','bridge','fill','outro'] as SectionKey[]) {
    const beats = d.sections[key].beats;
    const notes: [number,number,number,number,number,number][] = [];
    if (key === 'verse' || key === 'chorus' || key === 'bridge') {
      for (let b=0;b<Math.ceil(beats/bar);b++) {
        const variants=patterns[key], offset=(b+disc)%variants.length;
        // Select between rotating candidates; disc/bar variations survive identical drum scores.
        const rows=[variants[offset]!,variants[(offset+1)%variants.length]!];
        const row=phraseScore(rows[1]!,d,key,b,bar)>phraseScore(rows[0]!,d,key,b,bar)?rows[1]!:rows[0]!;
        for(let cell=0;cell<16;cell++) {
          const token=row[cell]; if (!token || token==='-') continue;
          const at=b*bar+cell*bar/16; if(at>=beats) continue;
          const layer=token==='p'?0:token==='x'?1:2;
          const velocity=mapGuitarVelocity(strokeBaseVelocity(cell,token==='/'),layer);
          const next=Array.from({length:15-cell},(_,i)=>cell+i+1).find(i=>row[i]!=='-') ?? 16;
          const space=(next-cell)*bar/16;
          const gate=layer===1?.09:layer===0?.17:token==='s'?.28:style===6?1.05:1.45;
          notes.push([Math.round(at*480),cell%2,velocity,Math.round(Math.min(gate,space*.9,beats-at)*480),token==='/'?1:0,layer]);
        }
      }
    }
    sections[key] = {beats,notes,src:`Generated ${style===6?'Funk':'Fusion'} ${key} ${disc+1}`};
  }
  return {channel:GUITAR_CHANNEL,sections};
}
export type StrumNote = { note:number; velocity:number; delayMs:number };
/** Actual D/G/B/e grips, frets 5..15, at most three fret steps; bass owns the low root.
 * Favor third/seventh plus supported extensions and closest motion from the preceding grip.
 * References: Fundamental Changes funk lessons and Premier Guitar funk-guitar orchestra.
 */
export function guitarVoicing(chord: Chord, previous: readonly number[] = []): number[] {
  const allowed=[...new Set(chordPiano(chord).filter(n=>n!==MUTE))], opens=[50,55,59,64];
  const root=allowed[0] ?? 0;
  const guides=allowed.filter(n=>[3,4,10,11].includes((n-root+12)%12));
  const extensions=allowed.filter(n=>[2,5,9].includes((n-root+12)%12));
  let best:number[]=[];let bestScore=Infinity;
  for(let base=5;base<=12;base++) {
    const candidates=opens.map(open=>Array.from({length:4},(_,i)=>open+base+i).filter(n=>allowed.includes(n%12)));
    const visit=(i:number,notes:number[],frets:number[])=>{
      if(i===4){
        const pcs=new Set(notes.map(n=>n%12));
        if(notes.length<3 || pcs.size<Math.min(3,allowed.length))return;
        // Monotone string pitches avoid implausible crossed grips and maintain sweep order.
        if(notes.some((n,j)=>j>0&&n<=notes[j-1]!))return;
        const reach=Math.max(...frets)-Math.min(...frets);
        const missingGuides=guides.filter(n=>!pcs.has(n)).length;
        const missingColor=extensions.length && !extensions.some(n=>pcs.has(n)) ? 1 : 0;
        const motion=previous.length ? notes.reduce((sum,n)=>sum+Math.min(...previous.map(p=>Math.abs(p-n))),0)/notes.length : 0;
        const score=missingGuides*36+missingColor*20+(notes.length-pcs.size)*16+reach*2+
          Math.abs(notes.reduce((a,b)=>a+b,0)/notes.length-68)+motion*5+
          (allowed.length>3 ? (notes.length-3)*5+(pcs.has(root)?4:0) : (4-notes.length)*3);
        if(score<bestScore){best=notes;bestScore=score;}return;
      }
      for(const n of candidates[i]??[])visit(i+1,[...notes,n],[...frets,n-opens[i]!]);
      visit(i+1,notes,frets);
    };visit(0,[],[]);
  }
  return best;
}
export function strumNotes(chord:Chord, velocity:number, up:boolean, random:()=>number=Math.random, previous:readonly number[]=[]): StrumNote[] {
  const notes=guitarVoicing(chord,previous);if(up)notes.reverse();
  const technique=velocity<=32?0:velocity<=64?1:2;
  const layer=GUITAR_LAYERS[technique];
  const target=GUITAR_OUTPUT_RANGES[technique];
  const bounds=velocity>=target[0] && velocity<=target[1] ? target : layer;
  const span=20+Math.max(0,Math.min(1,random()))*10;
  return notes.map((note,i)=>({note,delayMs:i*span/Math.max(1,notes.length-1),velocity:Math.max(bounds[0],Math.min(bounds[1],velocity+Math.round(Math.max(0,Math.min(1,random()))*2-1)))}));
}
/** Shared transport calls this with its source section origin; FILL continues that source, INTRO stays silent. */
export function guitarEvents(track:AccompanimentTrack, section:LoopKey, origin:number, from:number, until:number, outroBar:number|null):DrumEvent[] {
  const sec=track.sections[section], out:DrumEvent[]=[];
  if(outroBar!==null && outroBar>=from-1e-7 && outroBar<until-1e-7)out.push({beat:outroBar,note:0,velocity:mapGuitarVelocity(80,2),channel:8,guitar:true,outroRoot:true,position:0,bassSection:section,duration:Math.max(.1,until-outroBar)});
  const limit=outroBar===null?until:Math.min(until,outroBar);
  if(sec.beats<=0)return out;
  for(let cycle=Math.max(0,Math.floor((from-origin)/sec.beats));cycle<=Math.floor((limit-origin)/sec.beats);cycle++)for(const n of sec.notes){
    const beat=origin+cycle*sec.beats+n[0]/480;
    if(beat<from-1e-7 || beat>=limit-1e-7)continue;
    out.push({beat,note:0,velocity:n[2],channel:8,guitar:true,up:n[1]===1,slide:n[4]===1,duration:Math.min((n[3]??120)/480,limit-beat),position:beat-origin,bassSection:section});
  }
  return out;
}
