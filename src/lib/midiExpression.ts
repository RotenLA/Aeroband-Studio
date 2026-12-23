/** MIDI channels are always zero based; translation never controls routing. */
// Only bass is mixed over MIDI OUT; performance, parts and drums use the guitar's own mixer (protocol/mixer.ts).
export const EXPRESSION_GROUPS = ['bass'] as const;
export type ExpressionGroup = typeof EXPRESSION_GROUPS[number];
export type ExpressionValues = Record<ExpressionGroup, number>;
export const DEFAULT_EXPRESSION: ExpressionValues = { bass: 127 };
export const EXPRESSION_CHANNELS: Record<ExpressionGroup, readonly number[]> = { bass: [6] };
export const EXPRESSION_LABELS: Record<ExpressionGroup, string> = { bass: '贝斯' };
export function expressionMessages(group: ExpressionGroup, value: number): number[][] {
  if (!Number.isInteger(value) || value < 0 || value > 127) throw new Error('Invalid CC11 value');
  return EXPRESSION_CHANNELS[group].map(ch => [0xB0 | ch, 11, value]);
}
export const allExpressionMessages = (values: ExpressionValues) => EXPRESSION_GROUPS.flatMap(g => expressionMessages(g, values[g]));

export type ExpressionFlags = Record<ExpressionGroup, boolean>;
export type ExpressionMix = { mute: ExpressionFlags; solo: ExpressionFlags };
export const createExpressionMix = (): ExpressionMix => ({ mute: { bass:false }, solo: { bass:false } });
/** Legacy solo flags are ignored; only independent mute controls audibility. */
export function expressionAudible(group: ExpressionGroup, mix: ExpressionMix): boolean {
  return !mix.mute[group];
}
export const mixedExpressionMessages = (values: ExpressionValues, mix: ExpressionMix) => EXPRESSION_GROUPS.flatMap(g => expressionMessages(g, expressionAudible(g,mix) ? values[g] : 0));
