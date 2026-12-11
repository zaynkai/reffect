// Shared class strings. Literal strings on purpose, so Tailwind can see every class.

const base =
  'outline-2 outline-transparent transition-[box-shadow,border-color,background-color,opacity] duration-200 ease-standard focus-visible:border-transparent';

/** Focus state: the border disappears and a 2px cyan shadow ring eases in. */
export const focusRing = `${base} focus-visible:shadow-[0_0_0_2px_var(--color-cyan)]`;
/** Same, in crimson, for fields that are in an error state. */
export const focusRingError = `${base} focus-visible:shadow-[0_0_0_2px_var(--color-crimson)]`;
export const linkFocus = `${focusRing} rounded-md`;

export const primaryBtn = `bg-white text-black hover:bg-fg-muted h-12 w-full rounded-full font-medium disabled:opacity-60 ${focusRing}`;
// The secondary button keeps its border at rest.
export const secondaryBtn = `border border-line-strong text-fg hover:bg-raised flex h-12 w-full items-center justify-center gap-3 rounded-full font-medium ${focusRing}`;
export const fieldBase =
  'bg-canvas text-fg placeholder:text-fg-subtle h-12 w-full rounded-lg border px-4 text-start text-base';
