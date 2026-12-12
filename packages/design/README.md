# @reffect/design

Brand tokens for Reffect. `src/tokens.ts` is the source of truth; `src/theme.css` is generated
from it for Tailwind v4.

```bash
pnpm --filter @reffect/design build   # regenerate src/theme.css
pnpm --filter @reffect/design check   # fail if theme.css is stale (use in CI)
```

## Use

In a Tailwind v4 stylesheet:

```css
@import "tailwindcss";
@import "@reffect/design/theme.css";
```

Then use utilities such as `bg-bg`, `bg-panel`, `text-fg`, `text-fg-muted`, `border-line`,
`text-cyan`, `bg-track-audio`, `rounded-lg`, `ease-standard`.
In TypeScript: `import { color, track, motion } from "@reffect/design"`.

The default Tailwind palette is removed on purpose (`--color-*: initial`), so every color in
the product comes from this file.

## Rules

- Radius: `sm` is 8px, used by the studio for sections, clips and compact controls.

- `canvas` (pure black) is the page background of the marketing site and auth pages. `bg` and `panel`
  are the studio's surfaces, and serve as card surfaces on the site.
- Dark-first. A light theme comes later, as a second set of the same semantic names.
- Brand colors (cyan, amber, crimson) are accents: small touches, not large backgrounds.
- Timeline signals follow the brand document: audio is cyan, text is amber, effects and export are crimson.
- Contrast ratios are below (WCAG minimum: 4.5 for small text, 3 for large or bold text).
  White text on crimson is 4.0, so use it only for large or bold text (for example the export button label).
  Cyan and amber take dark text, never white.

| Pair | Ratio |
|---|---|
| fg on bg | 17.9 |
| fgMuted on bg | 12.1 |
| fgSubtle on bg | 7.1 |
| fgMuted on panel | 10.2 |
| cyan on bg | 8.7 |
| amber on bg | 11.1 |
| crimson on bg | 4.5 |
| onCyan on cyan | 8.7 |
| onAmber on amber | 11.1 |
| onCrimson (white) on crimson | 4.0 |
| bg-colored text (#171717) on crimson | 4.5 |
