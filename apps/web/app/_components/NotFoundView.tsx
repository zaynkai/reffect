import type { ReactNode } from 'react';
import { primaryBtn } from '@/lib/ui';
import { Logo } from './Logo';
import { Reveal } from './Reveal';

type Props = {
  title: string;
  body: string;
  cta: ReactNode;
};

/** The visual part of the 404 page. Pure props, so it works inside and outside the locale layout. */
export function NotFoundView({ title, body, cta }: Props) {
  return (
    <main className="mx-auto flex min-h-[calc(100dvh-4rem)] max-w-xl flex-col items-center justify-center gap-6 px-6 pb-16 text-center">
      <Reveal>
        <Logo size="lg" />
      </Reveal>
      <Reveal>
        {/* A ghosted numeral: present, but it never competes with the message. */}
        <p
          dir="ltr"
          aria-hidden="true"
          className="from-raised bg-linear-to-b to-transparent bg-clip-text text-8xl leading-none font-semibold tracking-tighter text-transparent select-none sm:text-9xl"
        >
          404
        </p>
      </Reveal>
      <Reveal delay={0.08}>
        <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">{title}</h1>
      </Reveal>
      <Reveal delay={0.14}>
        <p className="text-fg-muted max-w-sm text-sm sm:text-base">{body}</p>
      </Reveal>
      <Reveal delay={0.2}>{cta}</Reveal>
    </main>
  );
}

export const ctaClass = `${primaryBtn} inline-flex w-auto items-center justify-center px-8`;
