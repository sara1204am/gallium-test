import { defineConfig, devices, type Project } from '@playwright/test';

// ── CI scoping ───────────────────────────────────────────────────────────────
// CI runs a deliberately reduced **chromium smoke subset**, not the full matrix.
// Why (see branch fix/e2e-harness): the GitHub "Playwright E2E" job installs ONLY
// chromium and has a 20-minute budget, but the full 6-project matrix is ~2448
// tests on workers:1 and cannot fit — and the firefox/webkit browsers aren't even
// installed, so those projects would hard-error "Executable doesn't exist". So in
// CI we keep only `setup` + `e2e` (chromium) and drop firefox/webkit/mobile-chrome
// /portal. `portal` additionally needs an unseeded `testbeneficiary@ga10.local`
// account that CI does not create.
//
// This REDUCES CI E2E coverage on purpose — cross-browser, visual-baseline,
// offline/PWA, and portal suites are DEFERRED, not deleted. Fully reversible:
// locally (no CI env) all 6 projects still run. `@flaky`-tagged tests are
// additionally skipped in CI via `grepInvert` below.
const isCI = !!process.env.CI;

const setupProject: Project = {
  name: 'setup',
  testMatch: /auth\.setup\.ts/,
};

// CI smoke subset: the full chromium suite (~481 tests, workers:1) can't finish
// in the self-hosted runner budget. In CI run only this fast, stable core
// (page-load, auth, error pages, theme, a11y). Locally every spec still runs.
const CI_SMOKE = /e2e\/(navigation-smoke|auth)\.spec\.ts$/;

const chromiumProject: Project = {
  // Primary desktop Chromium project (kept as `e2e` so existing CI invocations
  // and visual baselines keep resolving). TEST-004 adds the cross-browser
  // matrix below; every project reuses the authenticated storage state.
  name: 'e2e',
  testMatch: isCI ? CI_SMOKE : undefined,
  use: {
    ...devices['Desktop Chrome'],
    storageState: 'e2e/.auth/admin.json',
  },
  dependencies: ['setup'],
};

// Cross-browser + mobile + portal. Excluded in CI (see note above); always run
// locally to preserve the full matrix.
const crossBrowserProjects: Project[] = [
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
  // ── Beneficiary Portal v2 ───────────────────────────────────────────────────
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
];

const projects: Project[] = isCI
  ? [setupProject, chromiumProject]
  : [setupProject, chromiumProject, ...crossBrowserProjects];

export default defineConfig({
  testDir: './e2e',
  timeout: 30_000,
  // Skip `@flaky`-tagged tests in CI only (per .claude/rules/testing.md). Locally
  // they still run. Tagged: no-baseline visual specs, offline/PWA/connectivity/
  // stress suites, and worker-dependent (`E2E_WORKER_RUNNING=1`) specs.
  grepInvert: isCI ? /@flaky/ : undefined,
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
  projects,
  webServer: {
    // In CI, serve a prebuilt production server (`next start`): every route is
    // precompiled, so the cold-turbopack first-hit lag of `pnpm dev` (which
    // flaked /forms and crashed /ai with ERR_CONNECTION_REFUSED) is gone. The
    // CI job builds with ENABLE_SW=0 beforehand and runs `pnpm start` here under
    // NODE_ENV=test + COOKIE_SECURE=false so auth cookies survive plain http.
    // Locally we keep `pnpm dev` for fast iteration.
    command: isCI ? 'pnpm start' : 'pnpm dev',
    // Use a static asset URL for the availability check — Next.js always
    // serves public/ files with 200, even when dynamic routes error out.
    // The dynamic root "/" can return 500 (unauthenticated server error)
    // which Playwright's isURLAvailable() would treat as "not running".
    url: `${process.env.E2E_BASE_URL ?? 'http://localhost:3650'}/favicon.svg`,
    reuseExistingServer: !process.env.CI,
    timeout: 300_000,
  },
});
