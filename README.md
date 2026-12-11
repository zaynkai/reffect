# Reffect

A fast, browser-first video editor for short-form creators. All processing happens
locally in the browser (WebCodecs): no uploads, no install, Arabic and English.

> Status: early development. Nothing here is production-ready yet.

## Layout

```
apps/
  web/        example.com            marketing site, signup / signin
  studio/     studio.example.com     the editor itself
packages/
  engine/     framework-free TypeScript: demux, decode, compose, export, project model
  design/     brand tokens shared by web and studio
sandbox/      throwaway spikes and tests; nothing in the product imports from here
docs/         plans and decisions
```

Folders appear as they are built, one commit at a time. See
[docs/BUILD-MAP.md](docs/BUILD-MAP.md) for the two-track plan (product build and sandbox).

## Requirements

- Node.js 22 or newer
- pnpm (version pinned in `package.json`; enable with `corepack enable`)

## Getting started

```bash
corepack enable
pnpm install
```

## Conventions

- Commits follow [Conventional Commits](https://www.conventionalcommits.org/):
  `feat(web): ...`, `fix(engine): ...`, `chore: ...`, `docs: ...`
- `main` stays releasable; work happens on short-lived branches and lands through pull requests.
- All files are UTF-8 with LF line endings (enforced by `.editorconfig` and `.gitattributes`).
- The engine package must not import React, Next.js, or any UI framework.

## License

Proprietary. All rights reserved.
