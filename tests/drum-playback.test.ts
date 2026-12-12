import { test, expect } from 'bun:test';
import { DrumPlayback, drumMessage, gmDrumNote, type DrumSuite } from '../src/lib/drumPlayback';
const suite:DrumSuite={bpm:120,beatsPerBar:4,intro:{beats:8,notes:[]},main:{beats:16,notes:[]},outro:{beats:4,notes:[]}};
test('preview plays three MAIN bars then OUTRO and stops',()=>{const p=new DrumPlayback(suite,true);expect(p.position(11).section).toBe('main');expect(p.position(12)).toEqual({section:'outro',beat:0});expect(p.position(16).section).toBe('stopped');});
test('selected plays complete INTRO A then MAIN loops',()=>{const p=new DrumPlayback(suite,false);expect(p.position(7).section).toBe('intro');expect(p.position(8)).toEqual({section:'main',beat:0});expect(p.position(24)).toEqual({section:'main',beat:0});});
for(const preview of [true,false])test(`manual stop splices OUTRO on beat for preview=${preview}`,()=>{const p=new DrumPlayback(suite,preview);p.stop(9.2);expect(p.position(9.9).section).not.toBe('outro');expect(p.position(10)).toEqual({section:'outro',beat:2});expect(p.position(12).section).toBe('stopped');});
test('GM drum messages use channel 10',()=>{expect(drumMessage(36,100,true)).toEqual([0x99,36,100]);expect(drumMessage(36,0,false)).toEqual([0x89,36,0]);});
test('source drum notes require explicit GM mapping',()=>{expect(gmDrumNote(24,{24:36})).toBe(36);expect(()=>gmDrumNote(25,{24:36})).toThrow();});