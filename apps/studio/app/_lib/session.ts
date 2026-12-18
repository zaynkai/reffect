/**
 * Who is signed in. There is no account backend yet, so everyone is a visitor. When sign-in exists this will read the
 * session the site sets (a cookie shared with the studio's domain) and the account menu will use it.
 */
export interface Session { name: string; avatarUrl?: string }
export function getSession(): Session | null {
  return null;
}

/** Where the site (sign-in, sign-up) lives. */
export const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3000';
