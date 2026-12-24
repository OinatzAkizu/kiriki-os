import next from 'eslint-config-next';
import nextTs from 'eslint-config-next/typescript';

const config = [
  { ignores: ['dist/**', '.next/**', 'node_modules/**', 'playwright-report/**', 'test-results/**', 'next-env.d.ts'] },
  ...next,
  ...nextTs,
  {
    rules: {
      // Al entrar, salir o empezar un chat se recarga a propósito: no debe quedar estado de la sesión anterior.
      '@next/next/no-location-assign-relative-destination': 'off',
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }],
    },
  },
  {
    // El dominio es cálculo puro: sin base de datos, sin React, sin Next.
    files: ['src/domain/**/*.ts'],
    rules: {
      'no-restricted-imports': ['error', { patterns: ['@/server/*', '@/components/*', 'react', 'next/*', 'drizzle-orm*'] }],
    },
  },
];

export default config;
