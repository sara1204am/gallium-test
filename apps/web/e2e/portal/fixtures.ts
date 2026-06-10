/**
 * Portal E2E fixtures.
 *
 * `portalTest`        — test extended with a `portalPage` fixture that provides
 *                       an authenticated portal Page (cookie-based JWT).
 * `unauthPortalPage`  — Page with no portal session (all portal cookies cleared).
 *
 * Authentication strategy: the test signs in via the real POST /api/portal/login
 * endpoint using the seeded test-beneficiary credentials from env vars
 * (PORTAL_E2E_USER / PORTAL_E2E_PASS, defaults for local dev below).
 * The resulting cookies are stored in `e2e/.auth/portal-beneficiary.json` once
 * per worker via the `storageState` mechanism, mirroring the admin auth.setup.ts
 * pattern already in the project.
 *
 * IMPORTANT: tests that call `portalPage` require a running backend (DB + app).
 * They are marked `test.fixme()` at call-site when the backend is unavailable.
 */
import * as path from 'path';
import { fileURLToPath } from 'url';
import { test as baseTest, expect, type Page } from '@playwright/test';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// ── Paths ─────────────────────────────────────────────────────────────────────

export const PORTAL_AUTH_FILE = path.join(__dirname, '../.auth/portal-beneficiary.json');

// ── Credentials (seeded test beneficiary) ────────────────────────────────────

const PORTAL_USER =
  process.env.PORTAL_E2E_USER ?? 'testbeneficiary@ga10.local';
const PORTAL_PASS =
  process.env.PORTAL_E2E_PASS ?? 'BeneficiaryTest123!';

// ── Login helper ─────────────────────────────────────────────────────────────

/**
 * Programmatic portal login: POST /api/portal/login and wait for the auth
 * cookie to be set.  Returns the `next` URL returned by the API so the caller
 * knows whether to land on /portal or /portal/onboarding.
 */
export async function portalLogin(page: Page): Promise<string> {
  // Navigate to the login page so the portal origin is active (needed for
  // cookies to be scoped correctly by the browser context).
  await page.goto('/portal/login');

  // Wait for the login form to hydrate: the submit button flips to
  // type="submit" once React attaches the onSubmit handler.
  const submit = page.getByRole('button', { name: /sign in/i });
  await expect(submit).toHaveAttribute('type', 'submit', { timeout: 10_000 });

  await page.getByLabel(/username or email/i).fill(PORTAL_USER);
  await page.getByLabel(/^password$/i).fill(PORTAL_PASS);
  await submit.click();

  // Wait until we leave /portal/login — may land on /portal or /portal/onboarding.
  await page.waitForURL(
    (url) => !url.pathname.startsWith('/portal/login'),
    { timeout: 15_000 },
  );

  return page.url();
}

// ── Fixture type ──────────────────────────────────────────────────────────────

interface PortalFixtures {
  /** Authenticated portal page. */
  portalPage: Page;
  /** Unauthenticated portal page (all cookies cleared). */
  unauthPortalPage: Page;
}

// ── Extended test ─────────────────────────────────────────────────────────────

export const portalTest = baseTest.extend<PortalFixtures>({
  /**
   * Provide an authenticated Page by logging in once at fixture setup.
   * The storage state is NOT pre-shared across tests (unlike the admin setup
   * project) because portal sessions are per-beneficiary and we want isolation;
   * each test gets a fresh in-flight session.
   */
  // eslint-disable-next-line no-empty-pattern
  portalPage: async ({ page }, use) => {
    await portalLogin(page);
    await use(page);
  },

  /**
   * Portal page with all cookies cleared — useful for testing redirect-to-login
   * and unauthenticated page states.
   */
  unauthPortalPage: async ({ page }, use) => {
    // Override the project-level storageState (admin.json) with an empty state.
    await page.context().clearCookies();
    await use(page);
  },
});

export { expect } from '@playwright/test';
