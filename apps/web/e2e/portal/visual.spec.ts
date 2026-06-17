/**
 * Portal visual-regression matrix (spec §4.2, §4.4, §4.6).
 *
 * Structure:
 *   - One test per route × viewport × theme (light | dark).
 *   - Thresholds inherited from playwright.config.ts (threshold 0.1,
 *     maxDiffPixelRatio 0.01, animations 'disabled') — per §4.2.
 *   - Clock frozen to 2026-06-09 for deterministic due-date rendering
 *     (spec §4.3: "freeze the clock to 2026-06-09").
 *   - Dark mode applied via localStorage 'ga10-portal-mode' + data attribute
 *     (mirrors the PortalThemeProvider pattern).
 *   - Volatile regions masked: notification badge counts, relative timestamps.
 *
 * Baseline workflow (spec §4.6):
 *   1. Generate:  pnpm --filter @ga10/web test:e2e -- --update-snapshots portal/visual.spec.ts
 *   2. CI:        pnpm --filter @ga10/web test:e2e -- portal/visual.spec.ts
 *   3. On diff:   classify per §4.7 (CRITICAL / MINOR / INTENTIONAL) — see README.md.
 *
 * Auth: authenticated routes are marked test.fixme() until the portal auth
 * fixture is wired in CI. Remove fixme and call portalLogin() when ready.
 */
import { type Locator, type Page, expect, test } from '@playwright/test';
import { settleForSnapshot } from '../_helpers/visual';

// ── Spec §4.2 thresholds (also set in playwright.config.ts — kept here as
//    documentation and for explicit per-assertion override if needed) ──────────

const SNAP = {
  threshold: 0.1,
  maxDiffPixelRatio: 0.01,
  animations: 'disabled' as const,
} as const;

// ── Spec §4.3 deterministic clock ────────────────────────────────────────────

const SNAPSHOT_DATE = new Date('2026-06-09T12:00:00.000Z');

// ── Viewports from spec §4.3 ─────────────────────────────────────────────────

const VIEWPORTS = [
  { name: 'mobile', width: 375, height: 812 },
  { name: 'tablet', width: 768, height: 1024 },
  { name: 'desktop', width: 1280, height: 900 },
] as const;

const MODES = ['light', 'dark'] as const;

// ── Route catalogue — spec §4.4 audit matrix ─────────────────────────────────

const PORTAL_ROUTES = [
  { path: '/portal/login', name: 'login', auth: false },
  { path: '/portal/signup', name: 'signup', auth: false },
  { path: '/portal/forgot-password', name: 'forgot-password', auth: false },
  { path: '/portal', name: 'dashboard', auth: true },
  { path: '/portal/forms', name: 'forms', auth: true },
  { path: '/portal/documents', name: 'documents', auth: true },
  { path: '/portal/library', name: 'library', auth: true },
  { path: '/portal/calendar', name: 'calendar', auth: true },
  { path: '/portal/certificates', name: 'certificates', auth: true },
  { path: '/portal/notifications', name: 'notifications', auth: true },
  { path: '/portal/help', name: 'help', auth: true },
  { path: '/portal/profile', name: 'profile', auth: true },
  { path: '/portal/security', name: 'security', auth: true },
  { path: '/portal/settings', name: 'settings', auth: true },
] as const;

// ── Volatile-region mask helpers ──────────────────────────────────────────────

/**
 * Masks common volatile regions that change between runs:
 *   - Notification-badge unread counts
 *   - Relative timestamps ("Updated 3s ago")
 */
function volatileMask(page: Page): Locator[] {
  return [
    page.locator('[data-notif-badge], .notif-badge'),
    page.locator('.rel-time, [data-rel-time], time'),
  ];
}

// ── Theme injection ───────────────────────────────────────────────────────────

/**
 * Injects theme mode + primary token into localStorage BEFORE the page loads
 * (via addInitScript — runs before navigation, not after).
 */
async function injectTheme(
  page: Page,
  mode: (typeof MODES)[number],
): Promise<void> {
  await page.addInitScript((m) => {
    try {
      // PortalThemeProvider reads 'ga10-portal-mode' from localStorage.
      localStorage.setItem('ga10-portal-mode', m);
      // Use the shipped default primary colour (spec §4.6 baseline default).
      localStorage.setItem('ga10-portal-primary', '#2563eb');
    } catch {
      /* storage unavailable — no-op */
    }
  }, mode);
}

/**
 * Force-apply the dark class/data-attribute after navigation in case
 * localStorage injection missed a CSR hydration cycle.
 */
async function forceTheme(
  page: Page,
  mode: (typeof MODES)[number],
): Promise<void> {
  if (mode === 'dark') {
    await page.evaluate(() => {
      // PortalRoot uses data-portal-mode on the root element.
      document.documentElement.setAttribute('data-portal-mode', 'dark');
      document.documentElement.classList.add('dark');
      const root = document.querySelector('.portal-root');
      if (root) {
        root.setAttribute('data-portal-mode', 'dark');
      }
    });
  }
}

// ── Shared setup per test ─────────────────────────────────────────────────────

async function prepPage(
  page: Page,
  vp: (typeof VIEWPORTS)[number],
  mode: (typeof MODES)[number],
): Promise<void> {
  await injectTheme(page, mode);
  await page.setViewportSize({ width: vp.width, height: vp.height });
  await page.clock.install({ time: SNAPSHOT_DATE });
}

// ── Generate visual tests — one per route × viewport × theme ─────────────────

for (const route of PORTAL_ROUTES) {
  for (const vp of VIEWPORTS) {
    for (const mode of MODES) {
      const tag = `${route.name}-${vp.name}-${mode}`;

      test(`visual: ${tag}`, async ({ page }) => {
        // All authenticated routes require a portal session — fixme until
        // portal auth is wired in CI.
        if (route.auth) {
          test.fixme(true, `${tag}: requires authenticated portal session — remove fixme when auth fixture is wired`);
        }

        await prepPage(page, vp, mode);
        await page.goto(route.path);
        await forceTheme(page, mode);
        await page.waitForLoadState('networkidle');
        await settleForSnapshot(page);

        await expect(page).toHaveScreenshot(
          `${tag}.png`,
          {
            ...SNAP,
            mask: volatileMask(page),
          },
        );
      });
    }
  }
}

// ── Additional state-specific captures from §4.4 matrix ──────────────────────
// These supplement the baseline captures above with specific interaction states.

test.describe('Portal visual — login error states @flaky', () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  for (const vp of VIEWPORTS) {
    for (const mode of MODES) {
      const tag = `login-error-${vp.name}-${mode}`;

      test(`visual: ${tag}`, async ({ page }) => {
        await prepPage(page, vp, mode);
        await page.goto('/portal/login');
        await forceTheme(page, mode);

        // Trigger a client-side validation error by blurring required fields.
        await page.getByLabel(/username or email/i).click();
        await page.getByLabel(/^password$/i).click();
        await page.keyboard.press('Tab');
        await settleForSnapshot(page);

        await expect(page).toHaveScreenshot(
          `${tag}.png`,
          { ...SNAP, mask: volatileMask(page) },
        );
      });
    }
  }
});

test.describe('Portal visual — signup with password meter @flaky', () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  for (const vp of VIEWPORTS) {
    for (const mode of MODES) {
      const tag = `signup-pw-meter-${vp.name}-${mode}`;

      test(`visual: ${tag}`, async ({ page }) => {
        await prepPage(page, vp, mode);
        await page.goto('/portal/signup');
        await forceTheme(page, mode);
        // Type a weak password to trigger the PwMeter.
        await page.getByLabel(/^password$/i).fill('weak');
        await settleForSnapshot(page);

        await expect(page).toHaveScreenshot(
          `${tag}.png`,
          { ...SNAP, mask: volatileMask(page) },
        );
      });
    }
  }
});

test.describe('Portal visual — upload modal @flaky', () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  for (const vp of VIEWPORTS) {
    for (const mode of MODES) {
      const tag = `documents-upload-modal-${vp.name}-${mode}`;

      test(`visual: ${tag}`, async ({ page }) => {
        test.fixme(true, `${tag}: requires authenticated portal session`);
        await prepPage(page, vp, mode);
        await page.goto('/portal/documents');
        await forceTheme(page, mode);
        await page.getByRole('button', { name: /upload/i }).click();
        const dialog = page.getByRole('dialog').filter({ hasText: /upload/i }).first();
        await expect(dialog).toBeVisible({ timeout: 5_000 });
        await settleForSnapshot(page);

        await expect(dialog).toHaveScreenshot(
          `${tag}.png`,
          { ...SNAP, mask: volatileMask(page) },
        );
      });
    }
  }
});

test.describe('Portal visual — assistant panel open @flaky', () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  for (const vp of VIEWPORTS) {
    for (const mode of MODES) {
      const tag = `assistant-panel-${vp.name}-${mode}`;

      test(`visual: ${tag}`, async ({ page }) => {
        test.fixme(true, `${tag}: requires authenticated portal session`);
        await prepPage(page, vp, mode);
        await page.goto('/portal');
        await forceTheme(page, mode);
        await page.getByRole('button', { name: /open ai assistant/i }).click();
        const panel = page.getByRole('dialog').first();
        await expect(panel).toBeVisible({ timeout: 5_000 });
        await settleForSnapshot(page);

        await expect(panel).toHaveScreenshot(
          `${tag}.png`,
          { ...SNAP, mask: volatileMask(page) },
        );
      });
    }
  }
});

test.describe('Portal visual — onboarding wizard (step 1) @flaky', () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  for (const vp of VIEWPORTS) {
    for (const mode of MODES) {
      const tag = `onboarding-step1-${vp.name}-${mode}`;

      test(`visual: ${tag}`, async ({ page }) => {
        test.fixme(true, `${tag}: requires authenticated new-beneficiary session`);
        await prepPage(page, vp, mode);
        await page.goto('/portal/onboarding');
        await forceTheme(page, mode);
        await settleForSnapshot(page);

        await expect(page).toHaveScreenshot(
          `${tag}.png`,
          { ...SNAP, mask: volatileMask(page) },
        );
      });
    }
  }
});
