/** User-triggered only: reset all five physical FX slots and choose the acoustic-pick tone. */
export const INITIAL_TONE = 'GA000';
export function initializeToneCommands(): string[] {
  return [
    ...Array.from({length:5},(_,s)=>`cmd_xmos_set_slot_enable 0 ${s} 0`),
    ...Array.from({length:5},(_,s)=>`cmd_xmos_set_slot_clean 0 ${s}`),
    'cmd_xmos_set_slot_algo_select 0 0 0 0 0 0',
    `cmd_set_tone ${INITIAL_TONE}`,
  ];
}
