// Dedicated Playwright config for the alerts module functional E2E.
//
// Run from apps/web (a dev server must already be up on E2E_BASE_URL):
//   pnpm exec playwright test --config=playwright.alerts.config.ts e2e/alerts.spec.ts
//
// Defaults to the local dev server on http://localhost:3650. The base config
// (playwright.config.ts) is left untouched — this is a sibling config so the
// existing suite is unaffected. The `setup` project logs in once
// (auth.setup.ts → admin@ga10.local) and writes e2e/.auth/admin.json, which the
// `alerts` project reuses as storageState.

import { defineConfig, devices } from '@playwright/test';

const BASE_URL = process.env.E2E_BASE_URL ?? 'http://localhost:3650';

export default defineConfig({
  testDir: './e2e',
  testMatch: /alerts\.spec\.ts|auth\.setup\.ts/,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  workers: 1,
  reporter: 'list',
  use: {
    baseURL: BASE_URL,
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
  },
  projects: [
    {
      name: 'setup',
      testMatch: /auth\.setup\.ts/,
    },
    {
      name: 'alerts',
      testMatch: /alerts\.spec\.ts/,
      dependencies: ['setup'],
      use: {
        ...devices['Desktop Chrome'],
        viewport: { width: 1440, height: 900 },
        storageState: 'e2e/.auth/admin.json',
      },
    },
  ],
});
