'use client';

import { getSession, SITE_URL } from '../_lib/session';
import { T, useLocale } from '../_lib/strings';
import { UserIcon } from './Icons';
import { pillSecondary } from './ui';

/**
 * Sign in (and create account) for a visitor; the studio works without either. `compact` is the editor's version:
 * just Sign in, so nothing competes with the work. Becomes the account menu once there are accounts.
 */
export function AccountNav({ className = '', compact = false }: { className?: string; compact?: boolean }) {
  const locale = useLocale();
  if (getSession()) return null; // the account menu goes here
  const signIn = `${SITE_URL}/${locale}/signin`;
  if (compact) {
    return (
      <a href={signIn} className={`bg-raised text-fg hover:bg-line inline-flex h-8 items-center gap-1.5 rounded-full px-3.5 text-xs font-medium outline-2 outline-transparent transition-[background-color,box-shadow] duration-200 ease-standard focus-visible:shadow-[0_0_0_2px_var(--color-cyan)] ${className}`}>
        <UserIcon size={14} />
        {T.navSignIn}
      </a>
    );
  }
  return (
    <nav className={`flex items-center gap-1 ${className}`}>
      <a href={signIn} className="text-fg-muted hover:text-fg hover:bg-raised inline-flex h-8 items-center rounded-sm px-3 text-xs font-medium outline-2 outline-transparent transition-shadow duration-200 ease-standard focus-visible:shadow-[0_0_0_2px_var(--color-cyan)]">{T.navSignIn}</a>
      <a href={`${SITE_URL}/${locale}/signup`} className={pillSecondary}>{T.navSignUp}</a>
    </nav>
  );
}
