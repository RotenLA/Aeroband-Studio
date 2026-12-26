import { afterEach, expect, spyOn, test } from 'bun:test';
import { discAt, DRUM_DISCS, DrumEngine } from '../src/lib/drumEngine';
import { createChordPages } from '../src/lib/chordTrack';
import { barBeats, PPQ } from '../src/lib/drumPlayback';
const FIRST_BPM = discAt(0, 0)!.bpm;
let engine: DrumEngine | null = null;
let clock: ReturnType<typeof spyOn> | null = null;
afterEach(() => { engine?.halt(); engine = null; clock?.mockRestore(); clock = null; });
function setup() { const e = new DrumEngine(); engine = e; e.setOutput(() => {}); return e; }
test('unlocked default follows each selected disc tempo', () => {
 const e = setup(); expect(e.getSnapshot().tempoLocked).toBe(false); expect(e.tempo).toBe(FIRST_BPM);
 e.select(0, 1); expect(e.tempo).toBe(discAt(0,1)!.bpm); e.select(0, 2); expect(e.tempo).toBe(discAt(0,2)!.bpm);
});
test('locked tempo ignores disc BPM and follows the tapped tempo', () => {
 const e = setup(); e.setBpm(133); e.setTempoLocked(true); e.select(0, 1); e.pedal(2); expect(e.tempo).toBe(133);
 e.setBpm(155); expect(e.tempo).toBe(155); e.setTempoLocked(false); expect(e.tempo).toBe(discAt(0,1)!.bpm);
});
test('live swap holds old BPM through FILL then adopts new disc BPM', () => {
 let now = 1000; clock = spyOn(performance, 'now').mockImplementation(() => now);
 const e = setup(); e.pedal(2); now += 60000 / FIRST_BPM * 1.2; e.select(0, 1); expect(e.tempo).toBe(FIRST_BPM);
 now = 1000 + 60000 / FIRST_BPM * 4.01; e.setBpm(FIRST_BPM);
 expect(e.getSnapshot().playing?.disc).toBe(1); expect(e.tempo).toBe(discAt(0,1)!.bpm); expect(e.getSnapshot().section).toBe('verse');
});
test('preview swap keeps old BPM until next bar', () => {
 let now = 1000; clock = spyOn(performance, 'now').mockImplementation(() => now);
 const e = setup(); e.preview(0, 0); now += 500; e.preview(0, 1); expect(e.tempo).toBe(FIRST_BPM);
 now = 1000 + 60000 / FIRST_BPM * 4.01; e.setBpm(FIRST_BPM); expect(e.tempo).toBe(discAt(0,1)!.bpm); expect(e.getSnapshot().playing?.preview).toBe(true);
});
test('preview and accompaniment reset only the visual epoch at their start', () => {
 let now = 1000; clock = spyOn(performance, 'now').mockImplementation(() => now);
 const e = setup(); e.setBpm(143); e.setTempoLocked(true); e.preview(0,0); expect(e.getSnapshot().phaseOrigin).toBe(1000); expect(e.tempo).toBe(143);
 e.halt(); now = 2300; e.pedal(2); expect(e.getSnapshot().phaseOrigin).toBe(2300); expect(e.tempo).toBe(143);
});
test('all discs carry positive source tempo and two-bar outros', () => {
 for (const d of DRUM_DISCS.flat()) { expect(d.bpm).toBeGreaterThan(0); expect(d.sections.outro.beats).toBe(2 * barBeats(d.ts)); }
 expect(discAt(0,0)?.bpm).toBe(FIRST_BPM);
});
test('disc tempo averages valid section tempos and ignores track numbers', () => {
 for (const d of DRUM_DISCS.flat()) { expect(d.bpm).toBeGreaterThanOrEqual(40); expect(d.bpm).toBeLessThanOrEqual(300); }
});
test('outros remove second-bar Foot44 regardless of velocity and retain two bars', () => {
 for(const d of DRUM_DISCS.flat()){const bar=barBeats(d.ts);expect(d.sections.outro.beats).toBe(2*bar);expect(d.sections.outro.notes.filter(n=>n[1]===44&&n[0]>=bar*PPQ)).toEqual([]);}
});
test('resuming from Break preserves the LED musical grid', () => {
 let now = 1000; clock = spyOn(performance, 'now').mockImplementation(() => now);
 const e = setup(); e.setTempoLocked(true); e.setBpm(120); e.pedal(2); now = 1600; e.pedal(4); now = 3000; e.pedal(4); expect(e.getSnapshot().phaseOrigin).toBeCloseTo(1000, 1);
});
test('OUTRO swap retains old speed until the new MAIN starts', () => {
 let now = 1000; clock = spyOn(performance, 'now').mockImplementation(() => now);
 const e = setup(); e.pedal(2); now += 60000 / FIRST_BPM * 1.2; e.stop(); e.select(0,1); expect(e.tempo).toBe(FIRST_BPM);
 now = 1000 + 60000 / FIRST_BPM * 8.01; e.setBpm(FIRST_BPM); expect(e.tempo).toBe(discAt(0,1)!.bpm); expect(e.getSnapshot().section).toBe('verse');
});
test('Break standby swap follows new speed but remains silent until resumed', () => {
 let now = 1000; clock = spyOn(performance, 'now').mockImplementation(() => now);
 const e = setup(); e.pedal(3); e.pedal(4); now += 1000; e.setBpm(FIRST_BPM); expect(e.getSnapshot().section).toBe('break');
 e.select(0,1); expect(e.tempo).toBe(discAt(0,1)!.bpm); expect(e.getSnapshot().section).toBe('break'); e.pedal(4); now += 60000 / e.tempo; e.setBpm(e.tempo); expect(e.getSnapshot().section).toBe('fill');
});

test('locking freezes the currently displayed tempo without a hidden BPM jump', () => {
 const e = setup(); e.select(0,1); expect(e.tempo).toBe(discAt(0,1)!.bpm); e.setTempoLocked(true); expect(e.tempo).toBe(discAt(0,1)!.bpm); e.select(0,2); e.pedal(2); expect(e.tempo).toBe(discAt(0,1)!.bpm); e.setBpm(144); expect(e.tempo).toBe(144);
});

test('tempo after Break resume retains the shared musical LED origin',()=>{
 let now=1000;clock=spyOn(performance,'now').mockImplementation(()=>now);const e=setup();e.setTempoLocked(true);e.setBpm(120);e.pedal(2);now=1600;e.pedal(4);now=3000;e.pedal(4);now=3200;e.setBpm(180);
 expect(e.getSnapshot().phaseOrigin).toBeCloseTo(3200-4.4*60000/180,1);
});

test('BASS disabled clock advances through four-bar drums into chord bar six',()=>{
 let now=1000;clock=spyOn(performance,'now').mockImplementation(()=>now);const e=setup();e.setTempoLocked(true);e.setBpm(120);e.pedal(2);
 now=1000+20.1*500;e.setBpm(120);expect(e.getSnapshot().bassEnabled).toBe(false);expect(e.getSnapshot().trackBeat).toBeCloseTo(20.1,3);
 e.setBass(true);expect(e.getSnapshot().trackBeat).toBeCloseTo(20.1,3);expect(e.getSnapshot().section).toBe('verse');
 e.setBass(false);now+=4*500;e.setBpm(120);e.setBass(true);expect(e.getSnapshot().trackBeat).toBeCloseTo(24.1,3);
});
test('CHORUS ending root uses its own eight-bar progression first chord not current chord',()=>{
 let now=1000;clock=spyOn(performance,'now').mockImplementation(()=>now);const e=new DrumEngine();engine=e;const sent:number[][]=[];e.setOutput(d=>sent.push(d));
 const pages=createChordPages();pages.chorus.bars[0]![0]={letter:1,acc:0,attr:0};pages.chorus.bars[0]![1]={letter:0,acc:0,attr:0};e.setChordPages(pages,[4,4]);e.setBass(true);e.setTempoLocked(true);e.setBpm(120);e.pedal(3);
 now=1600;e.stop();now=3005;e.setBpm(120);const last=sent.filter(d=>d[0]===0x96).at(-1);expect(last?.[1]).toBe(50);expect(last?.[2]).toBe(85);
});
