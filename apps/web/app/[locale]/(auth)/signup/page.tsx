import { hasLocale } from 'next-intl';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import { routing } from '@/i18n/routing';
import { AuthCard } from '@/app/_components/auth/AuthCard';

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  const t = await getTranslations({ locale, namespace: 'auth.signup' });
  return { title: `${t('title')} \u00b7 Reffect` };
}

export default async function Page({ params }: Props) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);

  return (
    <main className="mx-auto flex min-h-[calc(100dvh-4rem)] w-full items-start justify-center overflow-x-clip px-4 pt-4 pb-12 sm:items-center sm:pt-0">
      <AuthCard mode="signup" />
    </main>
  );
}
