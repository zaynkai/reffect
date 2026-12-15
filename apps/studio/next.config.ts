import type { NextConfig } from 'next';

const config: NextConfig = {
  // Both packages ship TypeScript source, so Next must compile them.
  transpilePackages: ['@reffect/design', '@reffect/engine'],
  // Hide the Next.js development indicator badge.
  devIndicators: false,
  // Allow cross-origin asset loading during local/tunnel previews.
  allowedDevOrigins: ['*.trycloudflare.com', '192.168.1.*'],
};

export default config;
