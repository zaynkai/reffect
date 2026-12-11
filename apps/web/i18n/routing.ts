import { defineRouting } from 'next-intl/routing';

// English is the default. To add a language: add its code here, create messages/<code>.json,
// and add its name in i18n/languages.ts (the type checker reminds you of the last two).
// First visit to "/" is resolved by: NEXT_LOCALE cookie, then the browser's
// Accept-Language, then this default.
export const routing = defineRouting({
  locales: ['en', 'ar'],
  defaultLocale: 'en',
  localePrefix: 'always',
});

export type Locale = (typeof routing.locales)[number];

const RTL: readonly string[] = ['ar'];
export const direction = (locale: string): 'rtl' | 'ltr' => (RTL.includes(locale) ? 'rtl' : 'ltr');
