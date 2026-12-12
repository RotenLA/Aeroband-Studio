export type Language = 'zh' | 'en';
export const DEFAULT_LANGUAGE: Language = 'zh';
export const LANGUAGE_KEY = 'aeroband.language.v1';
export const LANGUAGE_FADE_MS = 800;
export const BRAND_NAMES = new Set(['Aeroband', 'Aeroband Studio']);
export type Dictionary = Record<string, string>;

/** Presentation only: never use translated strings as protocol or storage values. */
export function createTranslator(zhEn: Dictionary, enZh: Dictionary) {
  const pattern = (dictionary: Dictionary, words: boolean) => {
    const keys = Object.keys(dictionary).filter(Boolean).sort((a, b) => b.length - a.length);
    return keys.length ? new RegExp(keys.map(key => {
      const escaped = key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      return words && /^[a-z]/i.test(key) ? `(?<![a-zA-Z])${escaped}(?![a-zA-Z])` : escaped;
    }).join('|'), 'g') : null;
  };
  const english = pattern(zhEn, false), chinese = pattern(enZh, true);
  return (source: string, language: Language): string => {
    if (!source.trim()) return source;
    if (BRAND_NAMES.has(source.trim())) return source;
    const dictionary = language === 'en' ? zhEn : enZh;
    const trimmed = source.trim();
    const exact = dictionary[trimmed];
    if (exact !== undefined) return source.replace(trimmed, exact);
    const regex = language === 'en' ? english : chinese;
    const protectedNames: string[] = [];
    let text = source.replace(/「[^」]*」|"[^"]*"/g, name => { protectedNames.push(name); return `\u0001${protectedNames.length - 1}\u0001`; });
    if (language === 'en') text = text.replace(/第\s*(\d+)\s*品/g, 'Fret $1');
    text = regex ? text.replace(regex, match => dictionary[match] ?? match) : text;
    return text.replace(/\u0001(\d+)\u0001/g, (_, index: string) => protectedNames[Number(index)] ?? '');
  };
}