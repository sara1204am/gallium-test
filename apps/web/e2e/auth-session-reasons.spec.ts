// Functional E2E for the per-reason login banners (AUTH-008).
//
// Run against the running dev server (port 3650):
//   E2E_BASE_URL=http://localhost:3650 pnpm exec playwright test \
//     e2e/auth-session-reasons.spec.ts --project=e2e
//
// When the session ends, the user is bounced to /login with a `?reason=` that
// explains WHY (so an eviction never looks like a bug):
//   • reason=idle           → warning banner "Signed out for inactivity"
//   • reason=session_expired → warning banner "Session expired"
//   • reason=force_logout    → error banner   "Session ended"
//
// These tests run UNAUTHENTICATED (empty storageState) so only the reason
// banner is asserted — the "already signed in" banner is irrelevant here. The
// copy is the default (English) catalog; the same keys exist in all 7 locales.

import { test, expect } from '@playwright/test';

// Force a clean, signed-out context regardless of the project's storageState.
test.use({ storageState: { cookies: [], origins: [] } });

const CASES = [
  { reason: 'idle', cls: /banner-warning/, title: 'Signed out for inactivity' },
  { reason: 'session_expired', cls: /banner-warning/, title: 'Session expired' },
  { reason: 'force_logout', cls: /banner-error/, title: 'Session ended' },
] as const;

for (const { reason, cls, title } of CASES) {
  test(`shows the ${reason} banner on /login?reason=${reason}`, async ({ page }) => {
    await page.goto(`/login?reason=${reason}`);

    // The banner is a labelled alert region with the reason-specific title.
    const banner = page.locator('.banner', { hasText: title });
    await expect(banner).toBeVisible();
    await expect(banner).toHaveClass(cls);

    // It must survive hydration (the bug we fixed: a stale i18n catalog made
    // the server render it and the client drop it). Re-check after the app
    // settles to prove it persists rather than flashing once.
    await page.waitForTimeout(1200);
    await expect(banner).toBeVisible();
  });
}

test('shows no reason banner on a plain /login', async ({ page }) => {
  await page.goto('/login');
  await expect(page.locator('.banner-warning, .banner-error')).toHaveCount(0);
});
