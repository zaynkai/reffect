import type { NextConfig } from 'next';
import createNextIntlPlugin from 'next-intl/plugin';

const withNextIntl = createNextIntlPlugin('./i18n/request.ts');

const config: NextConfig = {
  // The design package ships TypeScript source, so Next must compile it.
  transpilePackages: ['@reffect/design'],
  // The root layout lives in the dynamic [locale] segment, so unmatched URLs use global-not-found.
  experimental: { globalNotFound: true },
};

export default withNextIntl(config);
