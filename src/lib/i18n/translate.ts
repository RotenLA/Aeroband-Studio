import zhEn from './zh-en.json';
import enZh from './en-zh.json';
import vinylZhEn from './vinyl.zh-en.json';
import creationZhEn from './creation.zh-en.json';
import gameZhEn from './game.zh-en.json';
import firmwareZhEn from './firmware.zh-en.json';
import dreamZhEn from './dream.zh-en.json';
import { createTranslator, type Language } from '../language';

// Song-section words are never English sources; reversing them would turn the Chorus effect into 副歌.
const SECTION_ONLY = new Set(['Chorus']);
const vinylEnZh = Object.fromEntries(Object.entries(vinylZhEn).filter(([, en]) => !SECTION_ONLY.has(en)).map(([zh, en]) => [en, zh]));
export const translateText = createTranslator({ ...dreamZhEn, ...firmwareZhEn, ...creationZhEn, ...zhEn, ...vinylZhEn, ...gameZhEn }, { ...enZh, ...vinylEnZh });
export function preferredName(names: { zh: string; en: string } | undefined, language: Language, fallback = '') {
  return (language === 'en' ? names?.en || names?.zh : names?.zh || names?.en) || fallback;
}