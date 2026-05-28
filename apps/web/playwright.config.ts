import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: './e2e',
  timeout: 30_000,
  expect: { timeout: 8_000 },
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  workers: 1,
  reporter: process.env.CI ? 'github' : 'html',
  use: {
    baseURL: process.env.E2E_BASE_URL ?? 'http://localhost:3000',
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
  },
  projects: [
    {
      name: 'setup',
      testMatch: /auth\.setup\.ts/,
    },
    {
      name: 'e2e',
      use: {
        ...devices['Desktop Chrome'],
        storageState: 'e2e/.auth/admin.json',
      },
      dependencies: ['setup'],
    },
  ],
  webServer: {
    command: 'pnpm dev',
    // Use a static asset URL for the availability check — Next.js always
    // serves public/ files with 200, even when dynamic routes error out.
    // The dynamic root "/" can return 500 (unauthenticated server error)
    // which Playwright's isURLAvailable() would treat as "not running".
    url: `${process.env.E2E_BASE_URL ?? 'http://localhost:3000'}/favicon.svg`,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
});
