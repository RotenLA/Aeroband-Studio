import { expect, test } from 'bun:test';
import { DEFAULT_EXPRESSION, expressionMessages, allExpressionMessages, createExpressionMix, expressionAudible, mixedExpressionMessages } from '../src/lib/midiExpression';
test('Performance CC11 targets only zero-based 0..5,7,14 at 100', () => {
 expect(expressionMessages('performance',100)).toEqual([0,1,2,3,4,5,7,14].map(ch=>[0xb0|ch,11,100]));
});
test('Performance, keys 8, bass 6 and drums 9 initialize', () => {
 expect(allExpressionMessages(DEFAULT_EXPRESSION).slice(8)).toEqual([[0xb8,11,100],[0xb6,11,127],[0xb9,11,90]]);
});
test('Expression has MIDI bounds and preserves zero/full scale', () => {
 expect(expressionMessages('bass',0)).toEqual([[0xb6,11,0]]);
 expect(expressionMessages('bass',127)).toEqual([[0xb6,11,127]]);
 for (const v of [-1,128,NaN,1.5]) expect(()=>expressionMessages('bass',v)).toThrow();
});

test('Mute sends CC11 zero and restoring mute retains the fader, all performance channels included',()=>{
 const values={...DEFAULT_EXPRESSION,bass:93},mix=createExpressionMix();mix.mute.bass=true;mix.mute.performance=true;
 expect(mixedExpressionMessages(values,mix)).toContainEqual([0xb6,11,0]);
 for(const ch of [0,1,2,3,4,5,7,14])expect(mixedExpressionMessages(values,mix)).toContainEqual([0xb0|ch,11,0]);
 mix.mute.bass=false;expect(mixedExpressionMessages(values,mix)).toContainEqual([0xb6,11,93]);expect(values.bass).toBe(93);
});
test('Legacy solo flags have no effect, only independent mute determines audibility',()=>{
 const mix=createExpressionMix();mix.solo.bass=true;mix.mute.bass=true;
 expect(expressionAudible('drums',mix)).toBe(true);expect(expressionAudible('bass',mix)).toBe(false);
 expect(mixedExpressionMessages(DEFAULT_EXPRESSION,mix)).toContainEqual([0xb9,11,90]);
});
test('Reconnect restores mute independently of discarded solo flags',()=>{
 const mix=createExpressionMix();mix.solo.drums=true;mix.mute.bass=true;
 expect(mixedExpressionMessages(DEFAULT_EXPRESSION,mix).slice(8)).toEqual([[0xb8,11,100],[0xb6,11,0],[0xb9,11,90]]);
});

test("Initial mixer is performance127/keys100/bass127/drums90",()=>{expect(DEFAULT_EXPRESSION).toEqual({performance:127,keys:100,bass:127,drums:90});expect(allExpressionMessages(DEFAULT_EXPRESSION).slice(0,8)).toEqual([0,1,2,3,4,5,7,14].map(ch=>[0xb0|ch,11,127]));});
