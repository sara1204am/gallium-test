/**
 * Translation Manager — route, responsive, overlay & a11y audit.
 *
 * Added after the 2026-05-29 Playwright audit remediation (see
 * `tmp/translation_editor/PLAYWRIGHT_AUDIT_REPORT.md`). This spec is the
 * regression gate for the issues that audit found:
 *
 *   - P0-1  route stability: every route returns a usable page (no 500, no
 *           unhandled page error) on direct navigation.
 *   - P0-3  no `401 token_missing` console noise on authenticated first load.
 *   - P1-1/P1-4  no unintended document/main horizontal overflow at 375×812.
 *   - P1-3  the tab bar is reachable on mobile (horizontal scroll, not clipped).
 *   - P1-5  onboarding/spotlight stay suppressed for deterministic runs via the
 *           `ga10_tm_onboarding_suppressed` localStorage flag.
 *   - P2-9  no critical axe (button-name etc.) violations per route.
 *
 * Runs against `pnpm dev` with the seeded admin user from `auth.setup.ts`.
 * Requires bootstrap to have completed (editor renders, not the BootstrapGate).
 *
 * Run locally with:
 *   pnpm --filter @ga10/web exec playwright test translation-manager-audit
 */
import { test, expect, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

/**
 * Static routes owned by the module (audited desktop + mobile), post the
 * 5-tab IA redesign. Languages + Settings merged into /config; glossary,
 * shared and ai-reports were removed. The legacy /languages, /settings,
 * /fill/* and /review/* paths now permanent-redirect (still <500, audited
 * implicitly via the canonical targets below).
 */
const STATIC_ROUTES = [
  '/admin/translations',
  '/admin/translations/config',
  '/admin/translations/versions',
  '/admin/translations/history',
  '/admin/translations/flashcards',
] as const;

/** Dynamic routes — `es` must be an active, non-base language in the seed. */
const DYNAMIC_ROUTES = [
  '/admin/translations/flashcards/es?mode=fill',
  '/admin/translations/flashcards/es?mode=review',
] as const;

const ALL_ROUTES = [...STATIC_ROUTES, ...DYNAMIC_ROUTES];

/**
 * Suppress the onboarding wizard + spotlight tips so they never block the
 * module during the audit (the deterministic E2E flag introduced in P1-5).
 * NOTE: onboarding system was removed in Phase 1 refactor; this function
 * is kept as a no-op for backward compat but no longer needed.
 */
async function suppressOnboarding(_page: Page) {
  // Intentionally empty — onboarding/spotlight system was removed.
}

interface RouteProbe {
  serverErrors: string[];
  pageErrors: string[];
  tokenMissing: string[];
}

/** Attach console / pageerror / response collectors and return the buckets. */
function probe(page: Page): RouteProbe {
  const out: RouteProbe = { serverErrors: [], pageErrors: [], tokenMissing: [] };
  page.on('response', (res) => {
    if (res.status() >= 500 && res.url().includes('/translations')) {
      out.serverErrors.push(`${res.status()} ${res.url()}`);
    }
  });
  page.on('pageerror', (err) => out.pageErrors.push(String(err)));
  page.on('console', (msg) => {
    if (msg.type() === 'error' && /token_missing/i.test(msg.text())) {
      out.tokenMissing.push(msg.text());
    }
  });
  return out;
}

/** True if navigation landed on the login page (role lacks access / no session). */
function redirectedToLogin(page: Page) {
  return page.url().includes('/login');
}

async function criticalViolations(page: Page) {
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa'])
    // PrimeReact `Dropdown` renders a `tabindex="-1"` hidden native <select>
    // purely for form-submit compatibility; it duplicates the visible, properly
    // labelled `role="combobox"`. axe flags the duplicate's `select-name`, which
    // is a framework artifact, not a real unlabelled control — exclude it so the
    // gate stays meaningful for genuine labelling issues.
    .exclude('.p-dropdown-hidden-select')
    .analyze();
  return results.violations.filter((v) => v.impact === 'critical');
}

test.beforeEach(async ({ page }) => {
  await suppressOnboarding(page);
});

test.describe('Translation Manager — desktop route matrix', () => {
  for (const route of ALL_ROUTES) {
    test(`desktop: ${route} loads without 500 / page error`, async ({ page }) => {
      const p = probe(page);
      const res = await page.goto(route, { waitUntil: 'domcontentloaded' });
      await page.waitForLoadState('networkidle').catch(() => undefined);
      if (redirectedToLogin(page)) test.skip(true, 'route not reachable for this role');

      expect(res?.status() ?? 0, `top-level response for ${route}`).toBeLessThan(500);
      expect(p.serverErrors, `>=500 responses on ${route}`).toEqual([]);
      expect(p.pageErrors, `unhandled page errors on ${route}`).toEqual([]);
      // P0-3: no token_missing console errors once authenticated.
      expect(p.tokenMissing, `token_missing console errors on ${route}`).toEqual([]);
    });
  }

  test('desktop: tab bar exposes all module tabs', async ({ page }) => {
    await page.goto('/admin/translations');
    if (redirectedToLogin(page)) test.skip(true, 'route not reachable for this role');
    const tabs = page.getByRole('tab');
    // 5 module tabs: Translations, Config, Versions, History, Flashcards.
    await expect(tabs).toHaveCount(5);
  });
});

test.describe('Translation Manager — mobile route matrix (375×812)', () => {
  test.use({ viewport: { width: 375, height: 812 } });

  for (const route of ALL_ROUTES) {
    test(`mobile: ${route} has no horizontal overflow`, async ({ page }) => {
      const p = probe(page);
      await page.goto(route, { waitUntil: 'domcontentloaded' });
      await page.waitForLoadState('networkidle').catch(() => undefined);
      if (redirectedToLogin(page)) test.skip(true, 'route not reachable for this role');

      expect(p.serverErrors, `>=500 responses on ${route}`).toEqual([]);
      expect(p.pageErrors, `unhandled page errors on ${route}`).toEqual([]);

      // P1-1/P1-4: the document must not scroll horizontally. Intentionally-wide
      // tables live inside `.tm-hscroll` containers, so the page itself stays
      // within the viewport. Allow a 2px rounding tolerance.
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      );
      expect(overflow, `documentElement horizontal overflow on ${route}`).toBeLessThanOrEqual(2);
    });
  }

  test('mobile: every tab is reachable (tab bar scrolls, not clipped)', async ({ page }) => {
    await page.goto('/admin/translations');
    if (redirectedToLogin(page)) test.skip(true, 'route not reachable for this role');
    const tabs = page.getByRole('tab');
    await expect(tabs).toHaveCount(5);
    // The last tab must be scrollable into view and clickable despite the
    // narrow viewport (P1-3).
    const last = tabs.last();
    await last.scrollIntoViewIfNeeded();
    await expect(last).toBeVisible();
  });
});

test.describe('Translation Manager — accessibility (axe critical)', () => {
  for (const route of STATIC_ROUTES) {
    test(`a11y: ${route} has no critical violations`, async ({ page }) => {
      await page.goto(route);
      await page.waitForLoadState('networkidle').catch(() => undefined);
      if (redirectedToLogin(page)) test.skip(true, 'route not reachable for this role');
      const critical = await criticalViolations(page);
      expect(critical, JSON.stringify(critical.map((v) => v.id))).toEqual([]);
    });
  }
});
