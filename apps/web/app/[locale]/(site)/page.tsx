import { hasLocale, useTranslations } from 'next-intl';
import { setRequestLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { use } from 'react';
import { routing } from '@/i18n/routing';
import { Reveal } from '@/app/_components/Reveal';

export default function Home({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = use(params);
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  const t = useTranslations('home');

  return (
    <main className="mx-auto flex min-h-[calc(100dvh-4rem)] max-w-3xl flex-col items-center justify-center gap-6 px-6 text-center">
      <Reveal>
        <div className="flex items-center gap-3">
          <span className="flex gap-1.5" aria-hidden="true">
            <span className="size-2.5 rounded-full bg-cyan" />
            <span className="size-2.5 rounded-full bg-amber" />
            <span className="size-2.5 rounded-full bg-crimson" />
          </span>
          <h1 className="text-5xl font-semibold tracking-tight">Reffect</h1>
        </div>
      </Reveal>
      <Reveal delay={0.08}>
        <p className="text-fg-muted text-lg">{t('tagline')}</p>
      </Reveal>
    </main>
  );
}
