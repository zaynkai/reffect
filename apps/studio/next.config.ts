import type { NextConfig } from 'next';

const config: NextConfig = {
  // Both packages ship TypeScript source, so Next must compile them.
  transpilePackages: ['@reffect/design', '@reffect/engine'],
};

export default config;
