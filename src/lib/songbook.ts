import { z } from 'zod';
import { DEMO_TRACK, TRACK_TS, type TrackTs } from './chordTrack';
import { CHORD_ATTRS, type Chord } from './chords';
import type { SectionKey } from './drumPlayback';
export const SCALE_NAMES = ['自然大调','多利亚','自然小调','和声小调','五声音阶','布鲁斯小调'] as const;
// Exact pitch classes from the owner's 和弦_音阶表.xlsx; 7F entries are omitted.
const INTERVALS = [[0,2,4,5,7,9,11],[0,2,3,5,7,9,10],[0,2,3,5,7,8,10],[0,2,3,5,7,8,11],[0,2,4,7,9],[0,3,5,6,7,10]];
export const scalePitches = (root: number, scale: number) => (INTERVALS[scale] ?? []).map(n => (n+root)%12);
export const chordSchema = z.object({letter:z.number().int().min(0).max(6),acc:z.number().int().min(-2).max(2),attr:z.number().int().min(0).max(CHORD_ATTRS.length-1)});
const barsSchema=z.array(z.array(chordSchema.nullable()).max(4)).min(1).max(64);
const meterSchema=z.tuple([z.number(),z.number()]).refine(ts=>TRACK_TS.some(t=>t[0]===ts[0]&&t[1]===ts[1]));
export const songSchema=z.object({version:z.literal(1),name:z.string().trim().min(1).max(80),bpm:z.number().min(40).max(300),ts:z.tuple([z.number(),z.number()]).refine(ts=>TRACK_TS.some(t=>t[0]===ts[0]&&t[1]===ts[1])),root:z.number().int().min(0).max(11),scale:z.number().int().min(0).max(5),sections:z.array(z.object({name:z.string().max(80),type:z.enum(['introA','introB','verse','chorus','bridge','outro']),bars:barsSchema,marks:z.array(z.object({bar:z.number().int().min(0),beat:z.number().int().min(0).max(3),kind:z.enum(['fill','break'])}))})).min(1).max(64)}).superRefine((s,c)=>{s.sections.forEach((sec,i)=>sec.marks.forEach(m=>{if(m.bar>=sec.bars.length||m.beat>=(s.ts[1]===8?s.ts[0]/3:s.ts[0]))c.addIssue({code:'custom',path:['sections',i,'marks'],message:'Invalid mark position'});}));});
export type Song = z.infer<typeof songSchema>;
export const progressionSchema=z.object({version:z.literal(1),name:z.string().trim().min(1).max(80),ts:meterSchema,bars:barsSchema.refine(b=>b.length===8),pages:z.object({verse:barsSchema.refine(b=>b.length===8),chorus:barsSchema.refine(b=>b.length===8),bridge:barsSchema.refine(b=>b.length===8)}).optional()});
export type Progression = z.infer<typeof progressionSchema>;
export const defaultSong = (): Song => ({version:1,name:'新歌曲',bpm:110,ts:[4,4],root:9,scale:2,sections:[{name:'主歌',type:'verse',bars:DEMO_TRACK.map(b=>[...b]),marks:[]}]});
export type SongSpan={key:SectionKey;start:number;end:number;from:number;section:number;sectionStart:number;silent:boolean};
export function songTimeline(song:Song):SongSpan[]{
 const bar=song.ts[0]*4/song.ts[1], cell=bar/(song.ts[1]===8?song.ts[0]/3:song.ts[0]);let start=0;const spans:SongSpan[]=[];
 song.sections.forEach((sec,section)=>{const sectionStart=start;for(let b=0;b<sec.bars.length;b++){
  const marks=sec.marks.filter(m=>m.bar===b).sort((a,b)=>a.beat-b.beat);let pos=0;
  for(const m of marks){const at=m.beat*cell;if(at>pos)spans.push({key:sec.type,start:start+pos,end:start+at,from:b*bar+pos,section,sectionStart,silent:false});const end=m.kind==='fill'?bar:Math.min(bar,at+cell);spans.push({key:m.kind==='fill'?'fill':sec.type,start:start+at,end:start+end,from:m.kind==='fill'?at:b*bar+at,section,sectionStart,silent:m.kind==='break'});pos=end;if(pos===bar)break;}
  if(pos<bar)spans.push({key:sec.type,start:start+pos,end:start+bar,from:b*bar+pos,section,sectionStart,silent:false});start+=bar;
 }});return spans;
}
export function songChord(song:Song,section:number,position:number):Chord|null{
 const bars=song.sections[section]?.bars;if(!bars)return null;const n=song.ts[1]===8?song.ts[0]/3:song.ts[0],bar=song.ts[0]*4/song.ts[1];const index=Math.min(bars.length*n-1,Math.floor(Math.max(0,position)/(bar/n)));
 for(let i=index;i>=0;i--){const c=bars[Math.floor(i/n)]?.[i%n];if(c)return c;}return null;
}
export const songTempo = (locked:boolean,manual:number,song:number) => locked?manual:song;
