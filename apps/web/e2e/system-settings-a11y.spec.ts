/**
 * System Settings — Accessibility E2E tests (Playwright + @axe-core/playwright)
 *
 * Covers Wave 8, Task 8.4 of the system-settings implementation plan:
 *   - axe-core WCAG 2.0/2.1 Level AA scan per tab (no critical violations)
 *   - Keyboard navigation across the TabBar (Tab + Enter)
 *   - ESC closes the LocaleDropdown
 *
 * Follows the same pattern as `form-engine-a11y.spec.ts`:
 *   - Only `critical` impact violations cause a failure (design-level
 *     moderate/minor issues are tracked separately, not CI blockers).
 *   - All system-settings API calls are mocked so the tests run without
 *     a live worker.
 *   - Superadmin credentials required; tests skip gracefully when absent.
 *
 * Run:
 *   pnpm --filter @ga10/web exec playwright test e2e/system-settings-a11y.spec.ts --reporter=line
 */

import { test, expect, type BrowserContext, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

// ─── Superadmin auth helpers ──────────────────────────────────────────────────

const SUPERADMIN_EMAIL = process.env.E2E_SUPERADMIN_EMAIL ?? '';
const SUPERADMIN_PASSWORD = process.env.E2E_SUPERADMIN_PASSWORD ?? '';

async function loginAsSuperadmin(context: BrowserContext): Promise<Page | null> {
  if (!SUPERADMIN_EMAIL || !SUPERADMIN_PASSWORD) return null;

  const page = await context.newPage();
  await page.goto('/login');
  await page.getByLabel('Email').fill(SUPERADMIN_EMAIL);
  await page.getByLabel('Password').fill(SUPERADMIN_PASSWORD);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await page.waitForURL((url) => !url.pathname.startsWith('/login'), { timeout: 15_000 });
  return page;
}

// ─── Mock helpers ─────────────────────────────────────────────────────────────

const MOCK_SETTINGS = {
  themes: { defaultId: 'default', mode: 'light', customColors: {} },
  language: { locale: 'es' },
  branding: { logoH: null, logoV: null, favicon: null, faviconSizes: null, preset: null },
  login: { layout: 'split-left', solidColor: '#1e293b', overlayText: '', imageUrls: [] },
  consent: {
    cardBg: '#ffffff',
    cardFg: '#0f172a',
    accentColor: '#2563eb',
    borderColor: '#e2e8f0',
    fontFamily: 'inherit',
    showLogo: true,
    bannerUrl: null,
  },
};

async function mockApi(page: Page): Promise<void> {
  await page.route('**/api/admin/system-settings', (route) => {
    void route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(MOCK_SETTINGS),
    });
  });
  await page.route('**/api/admin/system-settings/**', (route) => {
    void route.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
  });
}

// ─── axe helper ───────────────────────────────────────────────────────────────

/**
 * Run axe on `page` and return only `critical`-impact violations.
 * Mirrors the pattern in `form-engine-a11y.spec.ts`.
 */
async function criticalViolations(page: Page) {
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa'])
    .analyze();
  return results.violations.filter((v) => v.impact === 'critical');
}

// ─── axe per tab ──────────────────────────────────────────────────────────────

// 6-domain model (§7): each domain page composes its settings as cards.
const TABS = [
  { name: 'appearance', path: '/admin/system-settings/appearance' },
  { name: 'access', path: '/admin/system-settings/access' },
  { name: 'localization', path: '/admin/system-settings/localization' },
  { name: 'performance', path: '/admin/system-settings/performance' },
  { name: 'data', path: '/admin/system-settings/data' },
  { name: 'files', path: '/admin/system-settings/files' },
] as const;

test.describe('System Settings — axe accessibility per tab', () => {
  for (const tab of TABS) {
    test(`${tab.name} tab has no critical axe violations`, async ({ context }) => {
      if (!SUPERADMIN_EMAIL || !SUPERADMIN_PASSWORD) {
        test.skip(true, `E2E_SUPERADMIN_EMAIL / E2E_SUPERADMIN_PASSWORD not set — ${tab.name} a11y test requires superadmin`);
        return;
      }
      const page = await loginAsSuperadmin(context);
      if (!page) {
        test.skip(true, 'Superadmin login failed');
        return;
      }

      await mockApi(page);
      await page.goto(tab.path);
      await page.waitForLoadState('networkidle').catch(() => undefined);

      // If the route was not reachable (layout notFound for wrong role), skip
      if (!page.url().includes('system-settings')) {
        test.skip(true, `system-settings/${tab.name} not reachable for this user`);
        await page.close();
        return;
      }

      // Wait for the content to stabilise before running axe
      await page.waitForTimeout(500);

      const critical = await criticalViolations(page);
      expect(
        critical,
        `Critical axe violations on ${tab.name}: ${JSON.stringify(critical.map((v) => ({ id: v.id, description: v.description })))}`,
      ).toEqual([]);

      await page.close();
    });
  }
});

// ─── Keyboard navigation across TabBar ───────────────────────────────────────

test.describe('System Settings — TabBar keyboard navigation', () => {
  test('Tab key traverses the TabBar links', async ({ context }) => {
    if (!SUPERADMIN_EMAIL || !SUPERADMIN_PASSWORD) {
      test.skip(true, 'E2E_SUPERADMIN_EMAIL / E2E_SUPERADMIN_PASSWORD not set — TabBar keyboard test requires superadmin');
      return;
    }
    const page = await loginAsSuperadmin(context);
    if (!page) {
      test.skip(true, 'Superadmin login failed');
      return;
    }

    await mockApi(page);
    await page.goto('/admin/system-settings/appearance');
    await page.waitForLoadState('networkidle').catch(() => undefined);
    if (!page.url().includes('system-settings')) {
      test.skip(true, 'system-settings route not reachable');
      await page.close();
      return;
    }

    // Focus the first domain link and verify keyboard movement
    // The nav renders 6 <a> links: appearance, access, localization, performance, data, files
    const tabLinks = page.locator('a[href*="/admin/system-settings/"]');
    const count = await tabLinks.count();
    expect(count).toBeGreaterThanOrEqual(2);

    // Focus the first domain link
    await tabLinks.first().focus();
    const firstFocused = await page.evaluate(() => document.activeElement?.textContent?.trim());
    expect(firstFocused).toMatch(/appearance|apariencia/i);

    // Tab to next
    await page.keyboard.press('Tab');
    const secondFocused = await page.evaluate(() => document.activeElement?.textContent?.trim());
    expect(secondFocused).toMatch(/access|acceso/i);

    await page.close();
  });

  test('Enter on a tab link navigates to that tab', async ({ context }) => {
    if (!SUPERADMIN_EMAIL || !SUPERADMIN_PASSWORD) {
      test.skip(true, 'E2E_SUPERADMIN_EMAIL / E2E_SUPERADMIN_PASSWORD not set — TabBar keyboard navigation requires superadmin');
      return;
    }
    const page = await loginAsSuperadmin(context);
    if (!page) {
      test.skip(true, 'Superadmin login failed');
      return;
    }

    await mockApi(page);
    await page.goto('/admin/system-settings/appearance');
    await page.waitForLoadState('networkidle').catch(() => undefined);
    if (!page.url().includes('system-settings')) {
      test.skip(true, 'system-settings route not reachable');
      await page.close();
      return;
    }

    // Find the Localization domain link and activate it via keyboard
    const localizationLink = page.locator('a[href*="system-settings/localization"]');
    await expect(localizationLink).toBeVisible({ timeout: 10_000 });
    await localizationLink.focus();
    await page.keyboard.press('Enter');

    // Should navigate to /localization
    await page.waitForURL('**/system-settings/localization', { timeout: 8_000 });
    await expect(page).toHaveURL(/system-settings\/localization/);

    await page.close();
  });
});

// ─── LocaleDropdown — ESC closes ─────────────────────────────────────────────

test.describe('System Settings — LocaleDropdown ESC behaviour', () => {
  test('ESC closes the open LocaleDropdown', async ({ context }) => {
    if (!SUPERADMIN_EMAIL || !SUPERADMIN_PASSWORD) {
      test.skip(true, 'E2E_SUPERADMIN_EMAIL / E2E_SUPERADMIN_PASSWORD not set — LocaleDropdown ESC test requires superadmin');
      return;
    }
    const page = await loginAsSuperadmin(context);
    if (!page) {
      test.skip(true, 'Superadmin login failed');
      return;
    }

    await mockApi(page);
    await page.goto('/admin/system-settings/localization');
    await page.waitForLoadState('networkidle').catch(() => undefined);
    if (!page.url().includes('system-settings')) {
      test.skip(true, 'system-settings route not reachable');
      await page.close();
      return;
    }

    // Open the LocaleDropdown (aria-haspopup=listbox trigger)
    const trigger = page.locator('[aria-haspopup="listbox"]').first();
    await expect(trigger).toBeVisible({ timeout: 12_000 });
    await trigger.click();

    // Listbox should now be visible
    const listbox = page.getByRole('listbox');
    await expect(listbox).toBeVisible({ timeout: 5_000 });

    // Press ESC — the keydown listener in LocaleDropdown closes the dropdown
    await page.keyboard.press('Escape');

    // Listbox should be gone
    await expect(listbox).not.toBeVisible({ timeout: 3_000 });

    // The trigger's aria-expanded should be false
    await expect(trigger).toHaveAttribute('aria-expanded', 'false');

    await page.close();
  });

  test('LocaleDropdown — open state has no critical axe violations', async ({ context }) => {
    if (!SUPERADMIN_EMAIL || !SUPERADMIN_PASSWORD) {
      test.skip(true, 'E2E_SUPERADMIN_EMAIL / E2E_SUPERADMIN_PASSWORD not set — LocaleDropdown a11y requires superadmin');
      return;
    }
    const page = await loginAsSuperadmin(context);
    if (!page) {
      test.skip(true, 'Superadmin login failed');
      return;
    }

    await mockApi(page);
    await page.goto('/admin/system-settings/localization');
    await page.waitForLoadState('networkidle').catch(() => undefined);
    if (!page.url().includes('system-settings')) {
      test.skip(true, 'system-settings route not reachable');
      await page.close();
      return;
    }

    // Open the dropdown before running axe
    const trigger = page.locator('[aria-haspopup="listbox"]').first();
    await expect(trigger).toBeVisible({ timeout: 12_000 });
    await trigger.click();
    await expect(page.getByRole('listbox')).toBeVisible({ timeout: 5_000 });

    const critical = await criticalViolations(page);
    expect(
      critical,
      `Critical violations with LocaleDropdown open: ${JSON.stringify(critical.map((v) => v.id))}`,
    ).toEqual([]);

    await page.close();
  });
});
