import type { NextConfig } from 'next';

const config: NextConfig = {
  // The design package ships TypeScript source, so Next must compile it.
  transpilePackages: ['@reffect/design'],
};

export default config;
