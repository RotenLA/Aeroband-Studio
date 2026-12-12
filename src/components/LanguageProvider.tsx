import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { DEFAULT_LANGUAGE, type Language } from '@/lib/language';
import { LanguageSurface } from '@/lib/i18n/surface';
import { translateText } from '@/lib/i18n/translate';

type LanguageContextValue = { language: Language; setLanguage: (language: Language) => void; t: (source: string) => string };
const LanguageContext = createContext<LanguageContextValue>({language:'zh', setLanguage: () => {}, t: source => translateText(source, 'zh')});
export const useLanguage = () => useContext(LanguageContext);

/** Shared by web and JUCE; changing language never remounts the control surface. */
export function LanguageProvider({children}: {children: ReactNode}) {
  const [language, updateLanguage] = useState<Language>(DEFAULT_LANGUAGE);
  const surface = useRef<LanguageSurface | null>(null);
  const requested = useRef<Language>(DEFAULT_LANGUAGE);
  useEffect(() => {
    const saved = DEFAULT_LANGUAGE;
    requested.current = saved;
    // A lazy Start route can hydrate after its parent effect; wait for the leaf's effect.
    const timer = setInterval(() => {
      if (!document.querySelector('[data-language-ready]')) return;
      clearInterval(timer);
      updateLanguage(saved);
      document.documentElement.lang = saved === 'en' ? 'en' : 'zh-CN';
      surface.current = new LanguageSurface(document.body, saved);
    }, 20);
    return () => { clearInterval(timer); surface.current?.destroy(); surface.current = null; };
  }, []);
  const setLanguage = (next: Language) => {
    if (requested.current === next) return;
    requested.current = next;
    surface.current?.switch(next, () => {
      updateLanguage(next);
    });
  };
  return <LanguageContext.Provider value={{language, setLanguage, t: source => translateText(source, language)}}>{children}</LanguageContext.Provider>;
}