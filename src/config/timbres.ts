/** Guitar base tones selectable at the chain input; code is sent as SET TONE 0x20 (01 FF + ASCII code). */
export const TIMBRES = [
  { code: 'GA000', name: '拨片木吉他' },
  { code: 'GA001', name: '指弹木吉他' },
  { code: 'GA002', name: '古典吉他' },
  { code: 'GE000', name: '清音电吉他1' },
  { code: 'GE001', name: '清音电吉他2' },
  { code: 'BE000', name: '电声贝斯' },
  { code: 'BA000', name: '原声贝斯' },
  { code: 'KA000', name: '原声钢琴' },
  { code: 'KE000', name: '罗德电钢琴' },
  { code: 'KE001', name: '调频电钢琴' },
  { code: 'WP000', name: '琵琶' },
  { code: 'WP001', name: '西塔琴' },
  { code: 'WP002', name: '尤克里里' },
  { code: 'WP003', name: '曼陀林' },
  { code: 'SN000', name: '正弦波领奏' },
  { code: 'SN001', name: '合成管乐' },
] as const;

/** Number of tone slots on the guitar that a timbre + FX preset can be stored to. */
export const GUITAR_TONE_SLOTS = 20;
