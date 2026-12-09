import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { color, track, radius, font, motion } from '../src/tokens.ts';

const kebab = (s: string) => s.replace(/[A-Z]/g, (m) => '-' + m.toLowerCase());
const line = (name: string, value: string) => `  --${name}: ${value};`;

const lines: string[] = [];

// Brand discipline: drop Tailwind's default palette so only Reffect colors exist.
lines.push('  --color-*: initial;');
lines.push(line('color-transparent', 'transparent'));
lines.push(line('color-current', 'currentColor'));
for (const [k, v] of Object.entries(color)) lines.push(line(`color-${kebab(k)}`, v));
for (const [k, v] of Object.entries(track)) lines.push(line(`color-track-${k}`, v));
lines.push('');
for (const [k, v] of Object.entries(radius)) lines.push(line(`radius-${k}`, v));
lines.push('');
lines.push(line('font-sans', font.sans));
lines.push(line('font-mono', font.mono));
lines.push('');
for (const [k, v] of Object.entries(motion.ease)) lines.push(line(`ease-${k}`, `cubic-bezier(${v.join(', ')})`));

const css = `/* GENERATED from src/tokens.ts. Do not edit by hand. */
/* Run: pnpm --filter @reffect/design build */

@theme {
${lines.join('\n')}
}
`;

const out = fileURLToPath(new URL('../src/theme.css', import.meta.url));

if (process.argv.includes('--check')) {
  const current = existsSync(out) ? readFileSync(out, 'utf8') : '';
  if (current !== css) {
    console.error('theme.css is out of date. Run: pnpm --filter @reffect/design build');
    process.exit(1);
  }
  console.log('theme.css is up to date');
} else {
  writeFileSync(out, css, 'utf8');
  console.log('wrote src/theme.css');
}
