import { expect, test } from 'bun:test';
import { DEFAULT_EXPRESSION, expressionMessages, allExpressionMessages, createExpressionMix, expressionAudible, mixedExpressionMessages } from '../src/lib/midiExpression';
test('Performance CC11 targets only zero-based 0..5,7,14 at 100', () => {
 expect(expressionMessages('performance',100)).toEqual([0,1,2,3,4,5,7,14].map(ch=>[0xb0|ch,11,100]));
});
test('Guitar is index 8, bass 6, drums 9 with initial expression 100/100/80', () => {
 expect(allExpressionMessages(DEFAULT_EXPRESSION).slice(8)).toEqual([[0xb8,11,100],[0xb6,11,100],[0xb9,11,80]]);
});
test('Expression has MIDI bounds and preserves zero/full scale', () => {
 expect(expressionMessages('guitar',0)).toEqual([[0xb8,11,0]]);
 expect(expressionMessages('guitar',127)).toEqual([[0xb8,11,127]]);
 for (const v of [-1,128,NaN,1.5]) expect(()=>expressionMessages('guitar',v)).toThrow();
});

test('Mute sends CC11 zero and restoring mute retains the fader, all performance channels included',()=>{
 const values={...DEFAULT_EXPRESSION,guitar:93},mix=createExpressionMix();mix.mute.guitar=true;mix.mute.performance=true;
 expect(mixedExpressionMessages(values,mix)).toContainEqual([0xb8,11,0]);
 for(const ch of [0,1,2,3,4,5,7,14])expect(mixedExpressionMessages(values,mix)).toContainEqual([0xb0|ch,11,0]);
 mix.mute.guitar=false;expect(mixedExpressionMessages(values,mix)).toContainEqual([0xb8,11,93]);expect(values.guitar).toBe(93);
});
test('Multiple solos coexist, non-solo strips mute, explicit mute wins and is retained on solo release',()=>{
 const mix=createExpressionMix();mix.solo.guitar=true;mix.solo.bass=true;mix.mute.bass=true;
 expect(expressionAudible('guitar',mix)).toBe(true);expect(expressionAudible('bass',mix)).toBe(false);expect(expressionAudible('drums',mix)).toBe(false);
 expect(mixedExpressionMessages(DEFAULT_EXPRESSION,mix)).toContainEqual([0xb9,11,0]);
 mix.solo.guitar=false;mix.solo.bass=false;
 expect(expressionAudible('bass',mix)).toBe(false);expect(mixedExpressionMessages(DEFAULT_EXPRESSION,mix)).toContainEqual([0xb9,11,80]);
});
test('Reconnect uses the effective mix, never unmutes a strip with a saved fader value',()=>{
 const mix=createExpressionMix();mix.solo.drums=true;
 expect(mixedExpressionMessages(DEFAULT_EXPRESSION,mix).slice(8)).toEqual([[0xb8,11,0],[0xb6,11,0],[0xb9,11,80]]);
});
