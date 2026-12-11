# Build map

Two tracks run side by side. Only what is proven in the sandbox graduates into the product.

```mermaid
flowchart LR
  subgraph Product["Build track: the product"]
    P0["Repo and tooling"] --> P1["Site: signup and signin<br/>example.com"]
    P1 --> P2["Studio shell<br/>studio.example.com"]
    P2 --> P3["Engine inside the studio"]
  end
  subgraph Sandbox["Sandbox track: tests"]
    S1["Spike 1: support check"] --> S2["Spike 2: export"]
    S2 --> S3["Spike 3: demux + VideoDecoder"]
    S3 --> S4["Spikes 4 to 6<br/>timeline, audio clock, Android"]
  end
  S4 --> P3
```

## Decisions so far

- Two domains: `example.com` (site and auth) and `studio.example.com` (the editor).
- The session cookie is set on the parent domain so the studio can read it.
- COOP/COEP headers (needed only for multi-threaded ffmpeg.wasm) are applied to the studio only.
- The studio works with no account. Login is optional and required only where a feature needs it
  (cloud save, cross-device, publishing, entitlements).
- The engine is framework-free TypeScript; the UI is a shell on top of it.
- Styling: Tailwind with brand tokens defined once in `packages/design`.
- Motion library for UI chrome only, never in the timeline or playhead hot path.
- Typography: Readex Pro only, for both Arabic and Latin (self-hosted through npm).
- Site and auth pages use a pure black canvas (`canvas` token); the studio keeps the brand neutrals.
- Not found: the root layout lives in the dynamic `[locale]` segment, so unmatched URLs use Next's
  `global-not-found` (behind `experimental.globalNotFound`), which renders its own localized document.
- Focus style: borders disappear on focus and a 2px cyan shadow ring eases in. Cards have no border;
  secondary buttons keep theirs. Auth pages use a minimal header (logo and language only).
- Locales: `en` (default) and `ar`, always prefixed (`/en`, `/ar`). A first visit to `/` resolves by
  `NEXT_LOCALE` cookie, then the browser's Accept-Language, then English. Direction follows the locale.
  A language menu lists every locale in `i18n/routing.ts`; adding one needs its code, a messages file and a
  name in `i18n/languages.ts` (the compiler enforces the last two).
- Auth pages focus their main input automatically (email, then the first code box).

## First MVP scope

Import video, trim and split, Arabic text overlay, 9:16 export.
Effects, the ad/watermark system, and other aspect ratios come in the second release.

## Commit plan

1. `chore: init repo`
2. `feat(design): brand tokens`
3. `feat(web): scaffold`
4. `feat(web): i18n and RTL`
5. `feat(web): signin and signup UI`
6. `feat(studio): shell`
7. `chore(sandbox): spikes`
