import type { Locale } from './routing';

// Each language is named in its own language. Record<Locale, ...> makes the compiler
// fail until every locale in routing.ts has an entry here.
export const LANGUAGES: Record<Locale, { label: string }> = {
  en: { label: 'English' },
  ar: { label: '\u0627\u0644\u0639\u0631\u0628\u064a\u0629' },
};
