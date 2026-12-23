import { expect, test } from 'bun:test';
import { DEFAULT_EXPRESSION, expressionMessages, allExpressionMessages, createExpressionMix, expressionAudible, mixedExpressionMessages } from '../src/lib/midiExpression';
test('Only bass is mixed over MIDI OUT: CC11 on zero-based channel 6, nothing for performance or drums', () => {
 expect(DEFAULT_EXPRESSION).toEqual({bass:127});
 expect(allExpressionMessages(DEFAULT_EXPRESSION)).toEqual([[0xb6,11,127]]);
});
test('Expression has MIDI bounds and preserves zero/full scale', () => {
 expect(expressionMessages('bass',0)).toEqual([[0xb6,11,0]]);
 expect(expressionMessages('bass',127)).toEqual([[0xb6,11,127]]);
 for (const v of [-1,128,NaN,1.5]) expect(()=>expressionMessages('bass',v)).toThrow();
});
test('Mute sends CC11 zero and restoring mute retains the fader',()=>{
 const values={...DEFAULT_EXPRESSION,bass:93},mix=createExpressionMix();mix.mute.bass=true;
 expect(mixedExpressionMessages(values,mix)).toEqual([[0xb6,11,0]]);
 mix.mute.bass=false;expect(mixedExpressionMessages(values,mix)).toEqual([[0xb6,11,93]]);expect(values.bass).toBe(93);
});
test('Legacy solo flags have no effect, only independent mute determines audibility',()=>{
 const mix=createExpressionMix();mix.solo.bass=true;
 expect(expressionAudible('bass',mix)).toBe(true);mix.mute.bass=true;expect(expressionAudible('bass',mix)).toBe(false);
});
