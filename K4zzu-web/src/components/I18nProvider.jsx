import { useCallback, useEffect, useMemo, useState } from 'react';
import { I18nContext } from '../hooks/useI18n.js';
import { LANGS, STRINGS } from '../i18n/strings.js';

const STORAGE_KEY = 'k4zzu:lang';

/**
 * Idioma de la interfaz. El HTML pre-renderizado está en inglés; al cargar se cambia al idioma
 * que la persona eligió antes o, si no eligió, al español cuando su navegador está en español.
 */
export function I18nProvider({ children }) {
  const [lang, setLang] = useState('en');

  useEffect(() => {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (LANGS.includes(saved)) setLang(saved);
    else if (navigator.language?.toLowerCase().startsWith('es')) setLang('es');
  }, []);

  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  const toggle = useCallback(() => {
    setLang((current) => {
      const next = current === 'en' ? 'es' : 'en';
      localStorage.setItem(STORAGE_KEY, next);
      return next;
    });
  }, []);

  const value = useMemo(() => ({ lang, t: STRINGS[lang], toggle }), [lang, toggle]);
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}
