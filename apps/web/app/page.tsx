import { Reveal } from './_components/Reveal';

// Placeholder home page: proves the toolchain (Tailwind tokens, Readex Pro, Motion).
export default function Home() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-3xl flex-col items-center justify-center gap-6 px-6 text-center">
      <Reveal>
        <div className="flex items-center gap-3">
          <span className="flex gap-1.5" aria-hidden="true">
            <span className="size-2.5 rounded-full bg-cyan" />
            <span className="size-2.5 rounded-full bg-amber" />
            <span className="size-2.5 rounded-full bg-crimson" />
          </span>
          <h1 className="text-5xl font-semibold tracking-tight">Reffect</h1>
        </div>
      </Reveal>
      <Reveal delay={0.08}>
        <p className="text-fg-muted text-lg">
          {'\u0645\u0648\u0646\u062a\u0627\u062c \u0633\u0631\u064a\u0639 \u0645\u0646 \u0645\u062a\u0635\u0641\u062d\u0643\u060c \u0628\u062f\u0648\u0646 \u0631\u0641\u0639 \u0645\u0644\u0641\u0627\u062a\u0643.'}
        </p>
      </Reveal>
    </main>
  );
}
