import type { Metadata } from 'next';
import { NextIntlClientProvider } from 'next-intl';
import { getLocale, getMessages, getTranslations } from 'next-intl/server';
import { LocaleMenu } from '@/app/_components/LocaleMenu';
import { Logo } from '@/app/_components/Logo';
import { ctaClass, NotFoundView } from '@/app/_components/NotFoundView';
import { direction } from '@/i18n/routing';
import './globals.css';

// Unmatched URLs (for example /ar/nope) land here. It bypasses the layouts, so it supplies
// its own <html>, styles, locale and next-intl provider.
export const metadata: Metadata = { title: 'Reffect' };

export default async function GlobalNotFound() {
  const locale = await getLocale();
  const t = await getTranslations({ locale, namespace: 'notFound' });
  const messages = await getMessages({ locale });

  return (
    <html lang={locale} dir={direction(locale)}>
      <body className="min-h-dvh">
        <NextIntlClientProvider locale={locale} messages={messages}>
          <header className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
            <a href={`/${locale}`} className="rounded-md" aria-label="Reffect">
              <Logo size="sm" wordmark />
            </a>
            <LocaleMenu />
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
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
