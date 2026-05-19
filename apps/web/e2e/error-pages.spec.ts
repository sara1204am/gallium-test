import { test, expect } from '@playwright/test';

test.describe('Error pages', () => {
  test('unknown route shows 404 page (not a crash)', async ({ page }) => {
    const response = await page.goto('/this-route-does-not-exist-at-all');
    // Next.js returns 404 or the app renders a not-found page
    expect(response?.status()).toBeOneOf([200, 404]);
    // Should not show a raw runtime crash
    await expect(page.getByText(/Application error|Unhandled Runtime Error/i)).not.toBeVisible();
    // Should show some not-found message or redirect to known route
    const has404Text = await page.getByText(/404|not found|página no encontrada/i).isVisible().catch(() => false);
    const redirectedHome = page.url().includes('localhost:3000/') && !page.url().includes('this-route');
    expect(has404Text || redirectedHome).toBeTruthy();
  });

  test('deeply nested unknown route also handled gracefully', async ({ page }) => {
    const response = await page.goto('/admin/nonexistent/path/deep');
    expect(response?.status()).toBeOneOf([200, 404]);
    await expect(page.getByText(/Application error|Unhandled Runtime Error/i)).not.toBeVisible();
  });

  test('unauthenticated access redirects to login (not 500)', async ({ page }) => {
    // Use a fresh context with no auth state to simulate unauthenticated request
    const newCtx = await page.context().browser()!.newContext({ storageState: { cookies: [], origins: [] } });
    const freshPage = await newCtx.newPage();
    const response = await freshPage.goto('/beneficiaries');
    // Should redirect to /login, not crash
    expect(response?.status()).toBeOneOf([200, 302, 303]);
    await freshPage.waitForURL(/\/login/, { timeout: 8_000 });
    await expect(freshPage).toHaveURL(/\/login/);
    await newCtx.close();
  });
});
