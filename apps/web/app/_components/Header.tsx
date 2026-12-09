import { Link } from '@/i18n/navigation';
import { LocaleSwitcher } from './LocaleSwitcher';

export function Header() {
  return (
    <header className="mx-auto flex h-16 max-w-6xl items-center justify-between px-6">
      <Link href="/" className="text-lg font-semibold tracking-tight">
        Reffect
      </Link>
      <LocaleSwitcher />
    </header>
  );
}
