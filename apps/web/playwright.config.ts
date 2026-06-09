import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: './e2e',
  timeout: 30_000,
  expect: {
    timeout: 8_000,
    // Visual-regression contract for the DataBrowser + Library redesign
    // (Spec B §7.2). Centralized here — do not inline per test except with a
    // documented justification. pixelmatch is the underlying engine.
    toHaveScreenshot: {
      threshold: 0.1, // per-pixel color tolerance (0–1)
      maxDiffPixelRatio: 0.01, // ≤1% diverging pixels → fail
      animations: 'disabled', // freeze CSS animations + transitions
      caret: 'hide',
      scale: 'css', // logical CSS pixels (DPR 1) — matches design tokens
    },
  },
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
    // Primary desktop Chromium project (kept as `e2e` so existing CI invocations
    // and visual baselines keep resolving). TEST-004 adds the cross-browser
    // matrix below; every project reuses the authenticated storage state.
    {
      name: 'e2e',
      use: {
        ...devices['Desktop Chrome'],
        storageState: 'e2e/.auth/admin.json',
      },
      dependencies: ['setup'],
    },
    {
      name: 'firefox',
      use: {
        ...devices['Desktop Firefox'],
        storageState: 'e2e/.auth/admin.json',
      },
      dependencies: ['setup'],
    },
    {
      name: 'webkit',
      use: {
        ...devices['Desktop Safari'],
        storageState: 'e2e/.auth/admin.json',
      },
      dependencies: ['setup'],
    },
    {
      name: 'mobile-chrome',
      use: {
        ...devices['Pixel 5'],
        storageState: 'e2e/.auth/admin.json',
      },
      dependencies: ['setup'],
    },
    // ── Beneficiary Portal v2 ─────────────────────────────────────────────────
    // Dedicated project so portal visual baselines land in e2e/snapshots/portal/
    // (spec §4.6) and do not co-mingle with admin snapshots.
    // Portal tests manage their own auth (no admin storageState).
    {
      name: 'portal',
      testMatch: /e2e\/portal\/.*/,
      snapshotDir: 'e2e/snapshots/portal',
      use: {
        ...devices['Desktop Chrome'],
        // Portal tests clear admin cookies in test.use({ storageState }) or
        // via portalLogin(). No storageState preset here.
      },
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
