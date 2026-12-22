// Journey tests: a learner's paths through the built site, in Chromium. The
// tests run against the static files in dist/, so build first (npm run build).
import { defineConfig, devices } from '@playwright/test';

const CI = Boolean(process.env.CI);
const PORT = 4399;

export default defineConfig({
  testDir: 'tests/journey',
  outputDir: 'test-results/artifacts',
  fullyParallel: true,
  forbidOnly: CI,
  retries: CI ? 1 : 0,
  workers: CI ? 2 : undefined,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: [['list'], ['html', { outputFolder: 'test-results/html', open: 'never' }]],
  globalSetup: './tests/journey/support/global_setup.mjs',
  globalTeardown: './tests/journey/support/global_teardown.mjs',
  use: {
    baseURL: `http://127.0.0.1:${PORT}`,
    trace: 'retain-on-failure',
  },
  // --ignore-lock keeps the server in the foreground, where the runner can
  // watch it and stop it: Astro otherwise moves preview to the background
  // when it detects an automated shell.
  webServer: {
    command: `npx astro preview --host 127.0.0.1 --port ${PORT} --ignore-lock`,
    url: `http://127.0.0.1:${PORT}/`,
    reuseExistingServer: !CI,
    timeout: 120_000,
  },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 800 } } },
    { name: 'phone', use: { ...devices['Pixel 7'] } },
  ],
});
