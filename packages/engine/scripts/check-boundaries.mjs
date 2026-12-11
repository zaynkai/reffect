// Fails if the engine imports UI frameworks, other workspace packages, or files outside src/.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const FORBIDDEN = [
  /^react($|\/)/, /^react-dom($|\/)/, /^next($|\/)/, /^next-intl($|\/)/,
  /^motion($|\/)/, /^tailwindcss($|\/)/, /^@reffect\/(?!engine($|\/))/,
];
const srcRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../src');

const files = [];
(function walk(dir) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p);
    else if (/\.(ts|tsx)$/.test(name)) files.push(p);
  }
})(srcRoot);

const problems = [];
for (const file of files) {
  const text = readFileSync(file, 'utf8');
  const re = /(?:import|export)\s[^'"]*?from\s*['"]([^'"]+)['"]|import\(\s*['"]([^'"]+)['"]\s*\)/g;
  for (const m of text.matchAll(re)) {
    const spec = m[1] ?? m[2];
    if (FORBIDDEN.some((r) => r.test(spec))) problems.push(`${relative(srcRoot, file)}: forbidden import "${spec}"`);
    if (spec.startsWith('.') && relative(srcRoot, resolve(dirname(file), spec)).startsWith('..')) {
      problems.push(`${relative(srcRoot, file)}: import escapes src/ "${spec}"`);
    }
  }
}
if (problems.length) {
  console.error('Engine boundary violations:\n' + problems.join('\n'));
  process.exit(1);
}
console.log(`engine boundaries ok (${files.length} files checked)`);
