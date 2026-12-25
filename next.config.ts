import type { NextConfig } from 'next';

const config: NextConfig = {
  // La imagen de Docker usa la salida autónoma; `next start` necesita la normal.
  output: process.env.KIRIKI_STANDALONE ? 'standalone' : undefined,
  poweredByHeader: false,
  serverExternalPackages: ['@node-rs/argon2', 'postgres', 'unpdf', 'web-push'],
  turbopack: { root: import.meta.dirname },
  devIndicators: false,
};

export default config;
