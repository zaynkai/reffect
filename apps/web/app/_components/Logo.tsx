import type { ReactNode } from 'react';

const SIZES = { xs: 16, sm: 24, md: 32, lg: 48, xl: 64, xxl: 96 } as const;

export type LogoSize = keyof typeof SIZES | number;

type Props = {
  /** A preset (xs, sm, md, lg, xl) or any pixel size. The wordmark scales with it. */
  size?: LogoSize;
  /** Show the "Reffect" wordmark next to the mark. */
  wordmark?: boolean;
  /** Accessible name when only the mark is shown. */
  title?: string;
  className?: string;
};

/** The Reffect mark (and optional wordmark). Server-safe: no hooks, no client code. */
export function Logo({ size = 'md', wordmark = false, title = 'Reffect', className = '' }: Props): ReactNode {
  const px = typeof size === 'number' ? size : SIZES[size];

  const mark = (
    <svg
      viewBox="0 0 48 48"
      width={px}
      height={px}
      className="shrink-0"
      focusable="false"
      {...(wordmark ? { 'aria-hidden': true } : { role: 'img', 'aria-label': title })}
    >
      <path className="fill-crimson" d="M11.63,43.5l-1.88-7.61c11.07-2.74,21.1-8.53,29.01-16.75l5.65,5.43c2.5,2.41,2.4,6.45-.21,8.73-7.29,6.37-15.74,11.25-24.9,14.38-3.29,1.12-6.83-.81-7.67-4.18Z" />
      <path className="fill-cyan" d="M3.18,38.38c-1.87-9.5-1.87-19.25,0-28.75.67-3.41,4.12-5.51,7.46-4.55l7.53,2.17c-3.16,10.96-3.16,22.54,0,33.5l-7.53,2.17c-3.34.96-6.78-1.14-7.46-4.55Z" />
      <path className="fill-amber" d="M38.76,28.86c-7.91-8.22-17.94-14.01-29.01-16.75l1.88-7.61c.83-3.37,4.38-5.31,7.67-4.18,9.16,3.13,17.61,8,24.9,14.38,2.61,2.28,2.71,6.32.21,8.73l-5.65,5.43Z" />
      <path className="fill-white" d="M11.43,5.31h0s0,0,0,0c12.34,3.05,23.56,9.53,32.38,18.69h0s0,0,0,0c-8.81,9.16-20.04,15.64-32.38,18.69h0s0,0,0,0c-3.53-12.21-3.53-25.17,0-37.38Z" />
    </svg>
  );

  if (!wordmark) return className ? <span className={className}>{mark}</span> : mark;

  return (
    <span dir="ltr" className={`inline-flex items-center ${className}`} style={{ gap: px * 0.3 }}>
      {mark}
      <span className="font-semibold tracking-tight" style={{ fontSize: px * 0.64, lineHeight: 1 }}>
        Reffect
      </span>
    </span>
  );
}
