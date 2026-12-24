import type { NextConfig } from 'next';

const config: NextConfig = {
  output: 'standalone',
  poweredByHeader: false,
  serverExternalPackages: ['@node-rs/argon2', 'postgres', 'unpdf'],
  turbopack: { root: import.meta.dirname },
  devIndicators: false,
};

export default config;
