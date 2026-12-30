/**
 * Factory tone and effects presets from the owner's 《出厂预设》 sheet; list order is the sheet's slot order.
 * The sheet predates the firmware ranges, so its bytes are 0..255 UI values, scaled only when sent.
 */
export type FactoryFx = { name: string; en: string; commands: string[] };
export type FactoryTone = { name: string; en: string; timbre: string; fx: string };

export const FACTORY_FX: readonly FactoryFx[] = [
  { name: '轻混响', en: 'LessReverb', commands: ['00 14 52 18 80 00 FF 04 00 60 80', '01 00', '02 00', '03 00', '04 00'] },
  { name: '经典合唱', en: 'Good Chorus', commands: ['00 04 5E 8A 15 02', '01 03 81 5E FF 80', '02 00', '03 00', '04 00'] },
  { name: '轻过载1', en: 'LessOD01', commands: ['00 0A 00 B5 1A 00', '01 14 AA 20 80 00 FF 0C 00 60 80', '02 03 80 5E FF FF', '03 00', '04 00'] },
  { name: '现代失真3', en: 'Modern Dist03', commands: ['00 09 80 58 98 CA 71 3E 00', '01 10 00 19', '02 14 AA 20 80 00 7D 0C 00 60 80', '03 00', '04 00'] },
  { name: '现代失真2', en: 'Modern Dist02', commands: ['00 0A 0C 69 46 00', '01 06 80 5E 8C B5 50 6B 00', '02 0E 00 19', '03 14 AA 20 80 00 FF 0C 00 60 80', '04 00'] },
];

export const FACTORY_TONES: readonly FactoryTone[] = [
  { name: '拨片木吉他', en: 'Acoustic Pick', timbre: 'GA000', fx: '轻混响' },
  { name: '指弹木吉他', en: 'Acoustic Finger', timbre: 'GA001', fx: '轻混响' },
  { name: '古典吉他', en: 'Classical Guitar', timbre: 'GA002', fx: '轻混响' },
  { name: '流行电吉他01', en: 'Electric Pop01', timbre: 'GE000', fx: '经典合唱' },
  { name: '经典过载01', en: 'Classic OD01', timbre: 'GE000', fx: '轻过载1' },
  { name: '经典失真', en: 'Classic Dist', timbre: 'GE000', fx: '现代失真3' },
  { name: '现代失真02', en: 'Modern Dist02', timbre: 'GE001', fx: '现代失真2' },
  { name: '流行钢琴', en: 'Piano Pop', timbre: 'KA000', fx: '轻混响' },
  { name: '罗斯电钢琴', en: 'Rhodes', timbre: 'KE000', fx: '轻混响' },
  { name: '调频电钢琴', en: 'FMEP', timbre: 'KE001', fx: '经典合唱' },
  { name: '合成管乐', en: 'Synth Brass', timbre: 'SN001', fx: '经典合唱' },
  { name: '尤克里里', en: 'Ukulele', timbre: 'WP002', fx: '轻混响' },
  { name: '西塔琴', en: 'Sitar', timbre: 'WP001', fx: '轻混响' },
  { name: '琵琶', en: 'Pipa', timbre: 'WP000', fx: '轻混响' },
];
