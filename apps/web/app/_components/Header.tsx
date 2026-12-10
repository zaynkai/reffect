import { useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import { LocaleSwitcher } from './LocaleSwitcher';

/** Marketing-site header: language, sign in, sign up. */
export function Header() {
  const t = useTranslations('nav');
  return (
    <header className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
      <Link href="/" className="text-lg font-semibold tracking-tight">
        Reffect
      </Link>
      <nav className="flex items-center gap-1">
        <LocaleSwitcher />
        {/* On phones only the primary action stays; the sign-up page links to sign in. */}
        <Link
          href="/signin"
          className="text-fg-muted hover:text-fg hidden rounded-md px-3 py-1.5 text-sm transition-colors sm:inline-flex"
        >
          {t('signin')}
        </Link>
        <Link
          href="/signup"
          className="hover:bg-fg-muted ms-1 rounded-lg bg-white px-4 py-1.5 text-sm font-medium text-black transition-colors"
        >
          {t('signup')}
        </Link>
      </nav>
    </header>
  );
}
