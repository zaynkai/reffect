import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { NextConfig } from 'next';

/** The app version shown in Settings, read from this package's package.json. */
const version = (() => {
  try { return (JSON.parse(readFileSync(join(process.cwd(), 'package.json'), 'utf8')) as { version?: string }).version ?? '0.0.0'; } catch { return '0.0.0'; }
})();

const config: NextConfig = {
  env: { NEXT_PUBLIC_APP_VERSION: version },
  // Both packages ship TypeScript source, so Next must compile them.
  transpilePackages: ['@reffect/design', '@reffect/engine'],
  // Hide the Next.js development indicator badge.
  devIndicators: false,
  // Allow cross-origin asset loading during local/tunnel previews.
  allowedDevOrigins: ['*.trycloudflare.com', '192.168.1.*'],
};

export default config;
