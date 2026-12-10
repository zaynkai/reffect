import { Link } from '@/i18n/navigation';
import { LocaleSwitcher } from './LocaleSwitcher';

/** Logo and language only. Used on the auth pages and the not-found page. */
export function MinimalHeader() {
  return (
    <header className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
      <Link href="/" className="text-lg font-semibold tracking-tight">
        Reffect
      </Link>
      <LocaleSwitcher />
    </header>
  );
}
