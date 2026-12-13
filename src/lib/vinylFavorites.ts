import { discCount, VINYL_STYLES } from './vinyl';
export type FavoriteDisc = { style: number; disc: number };
export const favoriteKey = (d: FavoriteDisc) => `${d.style}-${d.disc}`;
export function parseFavorites(value: unknown): FavoriteDisc[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  return value.filter((d): d is FavoriteDisc => {
    if (!d || typeof d !== 'object' || !Number.isInteger(d.style) || !Number.isInteger(d.disc) || d.style < 0 || d.style >= VINYL_STYLES.length || d.disc < 0 || d.disc >= discCount(d.style)) return false;
    const key = favoriteKey(d); if (seen.has(key)) return false; seen.add(key); return true;
  }).map(d => ({ style: d.style, disc: d.disc }));
}
export function toggleFavorite(list: FavoriteDisc[], disc: FavoriteDisc): FavoriteDisc[] {
  const key = favoriteKey(disc);
  return list.some(d => favoriteKey(d) === key) ? list.filter(d => favoriteKey(d) !== key) : parseFavorites([...list,disc]);
}
