import { hasLocale, useTranslations } from 'next-intl';
import { setRequestLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { use } from 'react';
import { routing } from '@/i18n/routing';
import { Logo } from '@/app/_components/Logo';
import { Reveal } from '@/app/_components/Reveal';

export default function Home({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = use(params);
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  const t = useTranslations('home');

  return (
    <main className="mx-auto flex min-h-[calc(100dvh-4rem)] max-w-3xl flex-col items-center justify-center gap-6 px-6 text-center">
      <Reveal>
        <h1>
          <Logo size="xl" wordmark />
        </h1>
      </Reveal>
      <Reveal delay={0.08}>
        <p className="text-fg-muted text-lg">{t('tagline')}</p>
      </Reveal>
    </main>
  );
}
