/** Demo catalogue only; never produces firmware commands. */
export const VINYL_STYLES = ['爵士', '摇滚', '放克', '流行', '蓝调'] as const;
export const DISCS_PER_STYLE = 10;
export const VISIBLE_DISCS = 5;
export type VinylState = { style: number; selected: number; offset: number; expanded: boolean; playing: number | null };
export const initialVinylState: VinylState = { style: 0, selected: 0, offset: 0, expanded: false, playing: null };
export type VinylAction = { type: 'expand' } | { type: 'close' } | { type: 'style'; style: number } | { type: 'scroll'; direction: number } | { type: 'select'; disc: number } | { type: 'play'; disc: number } | { type: 'stop' };
export function vinylReducer(s: VinylState, a: VinylAction): VinylState {
  switch (a.type) {
    case 'expand': return { ...s, expanded: !s.expanded };
    case 'close': return { ...s, expanded: false };
    case 'style': return a.style >= 0 && a.style < VINYL_STYLES.length ? { style: a.style, selected: 0, offset: 0, expanded: s.expanded, playing: null } : s;
    case 'scroll': return { ...s, offset: Math.max(0, Math.min(DISCS_PER_STYLE - VISIBLE_DISCS, s.offset + Math.sign(a.direction))) };
    case 'select': return a.disc >= 0 && a.disc < DISCS_PER_STYLE ? { ...s, selected: a.disc, expanded: false, playing: null } : s;
    case 'play': return a.disc >= 0 && a.disc < DISCS_PER_STYLE ? { ...s, playing: s.playing === a.disc ? null : a.disc } : s;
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
