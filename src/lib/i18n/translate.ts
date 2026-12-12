import zhEn from './zh-en.json';
import enZh from './en-zh.json';
import vinylZhEn from './vinyl.zh-en.json';
import { createTranslator, type Language } from '../language';

const vinylEnZh = Object.fromEntries(Object.entries(vinylZhEn).map(([zh, en]) => [en, zh]));
export const translateText = createTranslator({ ...zhEn, ...vinylZhEn }, { ...enZh, ...vinylEnZh });
export function preferredName(names: { zh: string; en: string } | undefined, language: Language, fallback = '') {
  return (language === 'en' ? names?.en || names?.zh : names?.zh || names?.en) || fallback;
}