/** Authored generative patterns, NOT decoded Scarbee material. One trigger is a complete strum. */
import { chordPiano, MUTE, type Chord } from './chords';
import type { AccompanimentTrack, DrumDisc, LoopKey, SectionKey, DrumEvent } from './drumPlayback';
export const GUITAR_CHANNEL = 8;
export const GUITAR_PROGRAM = 83;
export const GUITAR_LAYERS = [[1,32],[33,64],[65,127]] as const;
// Sixteenth-note cells: - = rest, p = palm, x = dead, s = sustain, / = slide-in sustain.
const PATTERNS = {
  funk: { verse: ['s-xpx-xs-xpx-x-x','sx-xp-xs-x-xp-xs'], chorus: ['/-xxs-xs-xxs-xsx','s-xs-xxs-xpx-xxs'], bridge: ['px-xpx-xsp-xpx-x','p-xxp-xsxp-xp-xs'] },
  fusion: { verse: ['s--xp-xs--xps-x-','s-x-p-xs--s-xpx-'], chorus: ['/-xs--xs-x-xs-x-','s--xs-x-/--xs-x-'], bridge: ['p-xs-xp-s--xp-xs','s-xp--xs-x-xs-xp'] },
} as const;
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
        const row=patterns[key][(b+disc)%2] ?? patterns[key][0];
        for(let cell=0;cell<16;cell++) {
          const token=row[cell]; if (!token || token==='-') continue;
          const at=b*bar+cell*bar/16; if(at>=beats) continue;
          const layer=token==='p'?0:token==='x'?1:2;
          const velocity=layer===0?23:layer===1?49:token==='/'?113:91;
          const gate=layer===1?.14:layer===0?.22:.65;
          notes.push([Math.round(at*480),cell%2,velocity,Math.round(Math.min(gate,beats-at)*480),token==='/'?1:0,layer]);
        }
      }
    }
    sections[key] = {beats,notes,src:`Generated ${style===6?'Funk':'Fusion'} ${key} ${disc+1}`};
  }
  return {channel:GUITAR_CHANNEL,sections};
}
export type StrumNote = { note:number; velocity:number; delayMs:number };
/** Top four physical strings, frets 5..15, at most four-fret reach. No arbitrary stacked piano chord. */
export function guitarVoicing(chord: Chord): number[] {
  const allowed=chordPiano(chord).filter(n=>n!==MUTE), opens=[50,55,59,64];
  let best:number[]=[];let bestScore=Infinity;
  for(let base=5;base<=12;base++) {
    const candidates=opens.map(open=>Array.from({length:4},(_,i)=>open+base+i).filter(n=>allowed.includes(n%12)));
    const visit=(i:number,notes:number[])=>{
      if(i===4){
        if(notes.length<3 || new Set(notes.map(n=>n%12)).size<Math.min(3,allowed.length))return;
        const score=(4-notes.length)*30+Math.abs((notes.reduce((a,b)=>a+b,0)/notes.length)-67)+Math.max(...notes)-Math.min(...notes);
        if(score<bestScore){best=notes;bestScore=score;}return;
      }
      for(const n of candidates[i]??[])visit(i+1,[...notes,n]);
      visit(i+1,notes);
    };visit(0,[]);
  }
  return best;
}
export function strumNotes(chord:Chord, velocity:number, up:boolean, random:()=>number=Math.random): StrumNote[] {
  const notes=guitarVoicing(chord);if(up)notes.reverse();
  const layer=velocity<=32?GUITAR_LAYERS[0]:velocity<=64?GUITAR_LAYERS[1]:GUITAR_LAYERS[2];
  const span=20+Math.max(0,Math.min(1,random()))*10;
  return notes.map((note,i)=>({note,delayMs:i*span/Math.max(1,notes.length-1),velocity:Math.max(layer[0],Math.min(layer[1],velocity+Math.round(random()*6-3)-(i%2)))}));
}
/** Shared transport calls this with its source section origin; FILL continues that source, INTRO stays silent. */
export function guitarEvents(track:AccompanimentTrack, section:LoopKey, origin:number, from:number, until:number, outroBar:number|null):DrumEvent[] {
  const sec=track.sections[section], out:DrumEvent[]=[];
  if(outroBar!==null && outroBar>=from-1e-7 && outroBar<until-1e-7)out.push({beat:outroBar,note:0,velocity:105,channel:8,guitar:true,outroRoot:true,position:0,bassSection:section,duration:Math.max(.1,until-outroBar)});
  const limit=outroBar===null?until:Math.min(until,outroBar);
  if(sec.beats<=0)return out;
  for(let cycle=Math.max(0,Math.floor((from-origin)/sec.beats));cycle<=Math.floor((limit-origin)/sec.beats);cycle++)for(const n of sec.notes){
    const beat=origin+cycle*sec.beats+n[0]/480;
    if(beat<from-1e-7 || beat>=limit-1e-7)continue;
    out.push({beat,note:0,velocity:n[2],channel:8,guitar:true,up:n[1]===1,slide:n[4]===1,duration:Math.min((n[3]??120)/480,limit-beat),position:beat-origin,bassSection:section});
  }
  return out;
}
