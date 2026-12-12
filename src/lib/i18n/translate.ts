import zhEn from './zh-en.json';
import enZh from './en-zh.json';
import { createTranslator, type Language } from '../language';

export const translateText = createTranslator(zhEn, enZh);
export function preferredName(names: { zh: string; en: string } | undefined, language: Language, fallback = '') {
  return (language === 'en' ? names?.en || names?.zh : names?.zh || names?.en) || fallback;
}