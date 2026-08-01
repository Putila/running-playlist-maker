import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import LanguageDetector from 'i18next-browser-languagedetector';

import en from './locales/en.ts';
import fi from './locales/fi.ts';
import { setActiveLocale } from '../utils/locale.ts';

export const SUPPORTED_LANGUAGES = ['en', 'fi'] as const;
export type Language = (typeof SUPPORTED_LANGUAGES)[number];

/** What each language is called in itself, for the switcher. */
export const LANGUAGE_NAMES: Record<Language, string> = {
  en: 'English',
  fi: 'Suomi',
};

/**
 * BCP 47 tags for Intl. Kept separate from the i18next language code because
 * they do different jobs: 'fi' selects the strings, 'fi-FI' decides that a
 * distance reads 21,42 km and a date 22.8.2026.
 */
const INTL_LOCALES: Record<Language, string> = {
  en: 'en-GB',
  fi: 'fi-FI',
};

const STORAGE_KEY = 'mara_lang';

export function isSupportedLanguage(value: string): value is Language {
  return (SUPPORTED_LANGUAGES as readonly string[]).includes(value);
}

/** Narrow whatever i18next resolved to one of ours. */
export function activeLanguage(): Language {
  const base = i18n.resolvedLanguage ?? i18n.language ?? 'en';
  return isSupportedLanguage(base) ? base : 'en';
}

function syncIntlLocale(): void {
  setActiveLocale(INTL_LOCALES[activeLanguage()]);
}

void i18n
  .use(LanguageDetector)
  .use(initReactI18next)
  .init({
    resources: {
      en: { translation: en },
      fi: { translation: fi },
    },
    fallbackLng: 'en',
    supportedLngs: SUPPORTED_LANGUAGES,
    // 'fi-FI' from a browser should resolve to our 'fi'.
    load: 'languageOnly',
    detection: {
      order: ['localStorage', 'navigator'],
      lookupLocalStorage: STORAGE_KEY,
      caches: ['localStorage'],
    },
    interpolation: {
      // React escapes for us; doing it twice mangles apostrophes.
      escapeValue: false,
    },
  });

syncIntlLocale();
i18n.on('languageChanged', syncIntlLocale);

export function changeLanguage(language: Language): void {
  void i18n.changeLanguage(language);
}

export default i18n;
