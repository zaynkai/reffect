import type { Metadata } from 'next';
import { getLocale, getTranslations } from 'next-intl/server';
import { ctaClass, NotFoundView } from '@/app/_components/NotFoundView';
import { direction, routing } from '@/i18n/routing';
import './globals.css';

// Unmatched URLs (for example /ar/nope) land here. It bypasses the layouts, so it
// supplies its own <html>, styles and locale, and avoids components that need
// the next-intl client context.
export const metadata: Metadata = { title: 'Reffect' };

const LANGUAGE_NAMES: Record<string, string> = {
  ar: '\u0627\u0644\u0639\u0631\u0628\u064a\u0629',
  en: 'English',
};

export default async function GlobalNotFound() {
  const locale = await getLocale();
  const t = await getTranslations({ locale, namespace: 'notFound' });
  const other = routing.locales.find((l) => l !== locale) ?? locale;

  return (
    <html lang={locale} dir={direction(locale)}>
      <body className="min-h-dvh">
        <header className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
          <a href={`/${locale}`} className="text-lg font-semibold tracking-tight">
            Reffect
          </a>
          <a
            href={`/${other}`}
            lang={other}
            className="text-fg-muted hover:text-fg rounded-md px-3 py-1.5 text-sm transition-colors"
          >
            {LANGUAGE_NAMES[other]}
          </a>
        </header>
        <NotFoundView
          title={t('title')}
          body={t('body')}
          cta={
            <a href={`/${locale}`} className={ctaClass}>
              {t('cta')}
            </a>
          }
        />
      </body>
    </html>
  );
}
