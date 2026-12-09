import { defineRouting } from 'next-intl/routing';

// Arabic is the default. First visit to "/" is resolved by: NEXT_LOCALE cookie,
// then the browser's Accept-Language, then this default.
export const routing = defineRouting({
  locales: ['ar', 'en'],
  defaultLocale: 'ar',
  localePrefix: 'always',
});

export type Locale = (typeof routing.locales)[number];

export const direction = (locale: string): 'rtl' | 'ltr' => (locale === 'ar' ? 'rtl' : 'ltr');
