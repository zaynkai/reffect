import type { NextConfig } from 'next';
import createNextIntlPlugin from 'next-intl/plugin';

const withNextIntl = createNextIntlPlugin('./i18n/request.ts');

const config: NextConfig = {
  // The design package ships TypeScript source, so Next must compile it.
  transpilePackages: ['@reffect/design'],
  // Hide the Next.js development indicator badge.
  devIndicators: false,
  // Allow cross-origin asset loading during local/tunnel previews.
  allowedDevOrigins: ['*.trycloudflare.com', '192.168.1.*'],
  // The root layout lives in the dynamic [locale] segment, so unmatched URLs use global-not-found.
  experimental: { globalNotFound: true },
};

export default withNextIntl(config);