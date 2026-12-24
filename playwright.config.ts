import { defineConfig } from '@playwright/test';

/** Necesita la aplicación compilada (`npm run build`) y PostgreSQL. La IA es un servidor de prueba local. */
export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 30_000,
  workers: 4,
  fullyParallel: true,
  reporter: 'list',
  use: { baseURL: 'http://localhost:3100', locale: 'es-ES', timezoneId: 'Europe/Madrid', viewport: { width: 1440, height: 900 }, trace: 'retain-on-failure' },
  webServer: { command: 'node --import tsx tests/e2e/server.ts', url: 'http://localhost:3100/api/health', reuseExistingServer: false, timeout: 60_000, gracefulShutdown: { signal: 'SIGTERM', timeout: 3000 } },
});
