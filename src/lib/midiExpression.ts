/** MIDI channels are always zero based; translation never controls routing. */
export const EXPRESSION_GROUPS = ['performance', 'guitar', 'bass', 'drums'] as const;
export type ExpressionGroup = typeof EXPRESSION_GROUPS[number];
export type ExpressionValues = Record<ExpressionGroup, number>;
export const DEFAULT_EXPRESSION: ExpressionValues = { performance: 100, guitar: 100, bass: 100, drums: 80 };
export const EXPRESSION_CHANNELS: Record<ExpressionGroup, readonly number[]> = { performance: [0,1,2,3,4,5,7,14], guitar: [8], bass: [6], drums: [9] };
export const EXPRESSION_LABELS: Record<ExpressionGroup, string> = { performance: '演奏', guitar: '吉他', bass: '贝斯', drums: '鼓' };
export function expressionMessages(group: ExpressionGroup, value: number): number[][] {
  if (!Number.isInteger(value) || value < 0 || value > 127) throw new Error('Invalid CC11 value');
  return EXPRESSION_CHANNELS[group].map(ch => [0xB0 | ch, 11, value]);
}
export const allExpressionMessages = (values: ExpressionValues) => EXPRESSION_GROUPS.flatMap(g => expressionMessages(g, values[g]));
