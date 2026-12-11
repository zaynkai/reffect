import { Link } from '@/i18n/navigation';
import { LocaleMenu } from './LocaleMenu';
import { Logo } from './Logo';

/** Logo and language only. Used on the auth pages and the not-found page. */
export function MinimalHeader() {
  return (
    <header className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
      <Link href="/" className="rounded-md" aria-label="Reffect">
        <Logo size="sm" wordmark />
      </Link>
      <LocaleMenu />
    </header>
  );
}
