/** Catalogue presentation; never produces firmware commands. */
import data from '@/data/drumDiscs.json';
export const VINYL_STYLES = ['流行', '摇滚', '民谣', '爵士', '布鲁斯', '融合', '放克', '拉丁', '波萨诺瓦', '电子'] as const;
export const DISCS_PER_STYLE = 30; // legacy maximum; rendering uses per-style counts
export const discCount = (style: number) => data.styles[style]?.discs.length ?? 0;
export const VISIBLE_DISCS = 5;
export type VinylState = { style: number; selected: number; offset: number; expanded: boolean; playing: number | null };
export const initialVinylState: VinylState = { style: 0, selected: -1, offset: 0, expanded: false, playing: null };
export type VinylAction = { type: 'expand' } | { type: 'close' } | { type: 'style'; style: number } | { type: 'scroll'; direction: number; count?: number } | { type: 'pick'; disc: number } | { type: 'select'; disc: number } | { type: 'play'; disc: number } | { type: 'stop' };
export function vinylReducer(s: VinylState, a: VinylAction): VinylState {
  switch (a.type) {
    case 'expand': return { ...s, expanded: !s.expanded };
    case 'close': return { ...s, expanded: false };
    case 'style': return a.style >= 0 && a.style < VINYL_STYLES.length ? { style: a.style, selected: -1, offset: 0, expanded: s.expanded, playing: null } : s;
    case 'scroll': return { ...s, offset: Math.max(0, Math.min((a.count ?? discCount(s.style)) - VISIBLE_DISCS, s.offset + Math.sign(a.direction))) };
    case 'select': return a.disc >= 0 && a.disc < discCount(s.style) ? { ...s, selected: a.disc, expanded: false, playing: null } : s;
    case 'pick': return a.disc >= 0 && a.disc < discCount(s.style) ? { ...s, selected: a.disc } : s;
    case 'play': return a.disc >= 0 && a.disc < discCount(s.style) ? { ...s, playing: s.playing === a.disc ? null : a.disc } : s;
    case 'stop': return { ...s, playing: null };
  }
}
/** Five visible positions plus hidden endpoints preserve the exit/entry motion. */
export function discPosition(disc: number, offset: number) {
  const index = disc - offset;
  const positions = [[0,-1.18],[-.73,-.65],[-1.06,0],[-.73,.65],[0,1.18]];
  const position = positions[index];
  return { x: position?.[0] ?? .85, y: position?.[1] ?? (index < 0 ? -1.18 : 1.18), visible: index >= 0 && index < VISIBLE_DISCS };
}
