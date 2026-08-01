import type en from './locales/en.ts';

/**
 * Makes every `t('some.key')` a compile-time check against en.json.
 *
 * This is the whole reason for choosing a typed setup: with several hundred keys
 * across fifty components, a mistyped key would otherwise render as the literal
 * key string in the UI and only be caught by someone looking at the right screen
 * in the right language.
 */
declare module 'i18next' {
  interface CustomTypeOptions {
    defaultNS: 'translation';
    resources: {
      translation: typeof en;
    };
  }
}
