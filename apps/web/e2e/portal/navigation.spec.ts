/**
 * Portal navigation — E2E suite.
 *
 * Tests the PortalShell header: desktop nav links, active-link indicator,
 * mobile hamburger drawer, and the user-menu logout flow.
 *
 * All tests require an authenticated portal session and are therefore marked
 * fixme until the portal auth fixture is fully wired in CI.
 */
import { test, expect } from '@playwright/test';

// Clear the admin storageState — portal tests must not carry admin cookies.
test.use({ storageState: { cookies: [], origins: [] } });

/**
 * NAV_LINKS from PortalShell (kept in sync with the component).
 * href → expected i18n key / visible label fragment.
 */
const NAV_LINKS = [
  { href: '/portal', labelPattern: /dashboard|home/i },
  { href: '/portal/forms', labelPattern: /forms/i },
  { href: '/portal/documents', labelPattern: /documents/i },
  { href: '/portal/library', labelPattern: /library/i },
  { href: '/portal/calendar', labelPattern: /calendar/i },
  { href: '/portal/certificates', labelPattern: /certificates/i },
  { href: '/portal/help', labelPattern: /help/i },
] as const;

test.describe('Portal navigation — desktop', () => {
  test.beforeEach(async ({ page }) => {
    test.fixme(true, 'Requires authenticated portal session (PORTAL_E2E_USER/PASS env vars + live backend)');
    // For when fixme is removed: log in and land on dashboard.
    await page.goto('/portal');
  });

  test('all nav links are visible in the desktop header', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    const nav = page.getByRole('navigation', { name: 'Main navigation' });
    await expect(nav).toBeVisible();
    for (const link of NAV_LINKS) {
      await expect(
        nav.getByRole('link').filter({ hasText: link.labelPattern }).first(),
      ).toBeVisible();
    }
  });

  test('clicking a nav link navigates to the correct route', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    const nav = page.getByRole('navigation', { name: 'Main navigation' });
    const formsLink = nav.getByRole('link').filter({ hasText: /forms/i });
    await formsLink.click();
    await expect(page).toHaveURL(/\/portal\/forms/, { timeout: 10_000 });
  });

  test('active nav link has the border-bottom underline indicator', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto('/portal/forms');
    const nav = page.getByRole('navigation', { name: 'Main navigation' });
    const formsLink = nav.getByRole('link').filter({ hasText: /forms/i });
    // The active link has `borderBottom: '2px solid var(--primary)'` inline.
    // We verify via computed style that the bottom border is 2px (not 0).
    const borderWidth = await formsLink.evaluate(
      (el) => getComputedStyle(el).borderBottomWidth,
    );
    expect(borderWidth).toBe('2px');
  });

  test('/portal dashboard link is active-only on exact /portal', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto('/portal/forms');
    const nav = page.getByRole('navigation', { name: 'Main navigation' });
    const homeLink = nav.getByRole('link').filter({ hasText: /dashboard|home/i }).first();
    const borderWidth = await homeLink.evaluate(
      (el) => getComputedStyle(el).borderBottomWidth,
    );
    // On /portal/forms the dashboard link should NOT be active (transparent border).
    expect(borderWidth).toBe('2px'); // transparent 2px is still 2px; check color instead
    const borderColor = await homeLink.evaluate(
      (el) => getComputedStyle(el).borderBottomColor,
    );
    // Active: primary color (non-transparent). Inactive: transparent.
    expect(borderColor).toMatch(/transparent|rgba\(0, 0, 0, 0\)/);
  });
});

test.describe('Portal navigation — mobile', () => {
  test.beforeEach(async ({ page }) => {
    test.fixme(true, 'Requires authenticated portal session');
    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto('/portal');
  });

  test('desktop nav is hidden on mobile viewport', async ({ page }) => {
    const nav = page.getByRole('navigation', { name: 'Main navigation' });
    // The CSS rule `.portal-shell-nav { display: none }` hides it below 768px.
    await expect(nav).toBeHidden();
  });

  test('hamburger button is visible on mobile', async ({ page }) => {
    const hamburger = page.getByRole('button', { name: /open menu/i });
    await expect(hamburger).toBeVisible();
  });

  test('clicking hamburger opens the nav drawer', async ({ page }) => {
    await page.getByRole('button', { name: /open menu/i }).click();
    // The Drawer renders with title="Menu".
    await expect(page.getByRole('dialog', { name: /menu/i })).toBeVisible({ timeout: 5_000 });
  });

  test('all nav links appear inside the mobile drawer', async ({ page }) => {
    await page.getByRole('button', { name: /open menu/i }).click();
    const drawer = page.getByRole('dialog', { name: /menu/i });
    await expect(drawer).toBeVisible();
    for (const link of NAV_LINKS) {
      await expect(
        drawer.getByRole('link').filter({ hasText: link.labelPattern }).first(),
      ).toBeVisible();
    }
  });

  test('clicking a mobile drawer link closes the drawer and navigates', async ({ page }) => {
    await page.getByRole('button', { name: /open menu/i }).click();
    const drawer = page.getByRole('dialog', { name: /menu/i });
    await expect(drawer).toBeVisible();
    await drawer.getByRole('link').filter({ hasText: /forms/i }).click();
    await expect(drawer).toBeHidden({ timeout: 5_000 });
    await expect(page).toHaveURL(/\/portal\/forms/, { timeout: 10_000 });
  });
});

test.describe('Portal user menu', () => {
  test.beforeEach(async ({ page }) => {
    test.fixme(true, 'Requires authenticated portal session');
    await page.goto('/portal');
  });

  test('user-menu trigger button is visible', async ({ page }) => {
    // The trigger is an avatar button with aria-label="User menu".
    await expect(page.getByRole('button', { name: /user menu/i })).toBeVisible();
  });

  test('clicking the user-menu button opens the dropdown', async ({ page }) => {
    await page.getByRole('button', { name: /user menu/i }).click();
    // The dropdown contains Security / Settings / Log out items.
    await expect(page.getByRole('menuitem', { name: /security/i })).toBeVisible({ timeout: 3_000 });
    await expect(page.getByRole('menuitem', { name: /settings/i })).toBeVisible();
    await expect(page.getByRole('menuitem', { name: /log out|logout/i })).toBeVisible();
  });

  test('logout menu item redirects to /portal/login', async ({ page }) => {
    await page.getByRole('button', { name: /user menu/i }).click();
    await page.getByRole('menuitem', { name: /log out|logout/i }).click();
    await page.waitForURL(/\/portal\/login/, { timeout: 15_000 });
    await expect(page).toHaveURL(/\/portal\/login/);
  });

  test('security menu item navigates to /portal/security', async ({ page }) => {
    await page.getByRole('button', { name: /user menu/i }).click();
    await page.getByRole('menuitem', { name: /security/i }).click();
    await expect(page).toHaveURL(/\/portal\/security/, { timeout: 10_000 });
  });

  test('settings menu item navigates to /portal/settings', async ({ page }) => {
    await page.getByRole('button', { name: /user menu/i }).click();
    await page.getByRole('menuitem', { name: /settings/i }).click();
    await expect(page).toHaveURL(/\/portal\/settings/, { timeout: 10_000 });
  });

  test('notification bell navigates to /portal/notifications', async ({ page }) => {
    await page.getByRole('button', { name: /notifications/i }).click();
    await expect(page).toHaveURL(/\/portal\/notifications/, { timeout: 10_000 });
  });
});
