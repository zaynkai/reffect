'use client';

import { useLocale, useTranslations } from 'next-intl';
import { Link, usePathname } from '@/i18n/navigation';
import { routing, type Locale } from '@/i18n/routing';

// Each language is named in its own language, so it is always recognizable.
const NAMES: Record<Locale, string> = {
  ar: '\u0627\u0644\u0639\u0631\u0628\u064a\u0629',
  en: 'English',
};

export function LocaleSwitcher() {
  const locale = useLocale() as Locale;
  const pathname = usePathname();
  const t = useTranslations('locale');
  const other = routing.locales.find((l) => l !== locale) ?? locale;

  return (
    <Link
      href={pathname}
      locale={other}
      lang={other}
      aria-label={t('switchLabel')}
      className="text-fg-muted hover:text-fg rounded-md px-3 py-1.5 text-sm transition-colors"
    >
      {NAMES[other]}
    </Link>
  );
}
