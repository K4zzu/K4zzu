import { createContext, useContext } from 'react';
import { STRINGS } from '../i18n/strings.js';

/** Idioma actual: { lang, t (textos de la interfaz), toggle() }. Lo provee <I18nProvider>. */
export const I18nContext = createContext({ lang: 'en', t: STRINGS.en, toggle: () => {} });

export const useI18n = () => useContext(I18nContext);
