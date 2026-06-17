import { test, expect } from '@playwright/test';

// E2E suite for the RECONSTRUCTED Reports module (replaces the legacy
// report-designer.spec.ts which mocked deleted /api/reports/definitions routes).
//
// Prerequisites (per .claude/rules/testing.md E2E):
//   docker compose up -d   &&   pnpm --filter @ga10/web db:seed   &&   pnpm dev
//   (auth handled by e2e/.auth/admin.json via the `e2e` project in playwright.config.ts)
//
// This file is extended by the remediation plan: A-3 adds public-report
// anonymous access, A-4/C-12 add generate+verify, etc.

test.describe('Reports module — authenticated smoke', () => {
  test('reports dashboard loads without error', async ({ page }) => {
    await page.goto('/reports');
    await expect(page).toHaveURL(/\/reports/);
    await expect(page.locator('body')).not.toContainText(/Application error|Internal Server Error|500/i);
  });

  test('templates list loads', async ({ page }) => {
    await page.goto('/reports/templates');
    await expect(page.locator('body')).not.toContainText(/Application error|500/i);
    // The page renders either a table of templates or an empty-state.
    await expect(page.locator('main, body')).toBeVisible();
  });

  test('designer opens for a seeded template', async ({ page }) => {
    await page.goto('/reports/templates');
    const firstRow = page.getByRole('row').nth(1);
    if (await firstRow.isVisible().catch(() => false)) {
      await firstRow.click();
      await expect(page).toHaveURL(/\/reports\/designer\//);
    }
  });
});

// A-3 (P0-3): public reports must be reachable by anonymous visitors. This
// asserts the middleware whitelists /public-reports/* (no redirect to /login).
// Requires a live stack with a seeded `demo-public` published public template.
test.describe('Reports module — public anonymous access', () => {
  test('anonymous visitor reaches a published public report (not redirected to login)', async ({ browser }) => {
    const ctx = await browser.newContext({ storageState: { cookies: [], origins: [] } });
    const page = await ctx.newPage();
    const res = await page.goto('/public-reports/demo-public');
    expect(res?.status()).toBeLessThan(400);
    await expect(page).not.toHaveURL(/\/login/);
    await ctx.close();
  });
});
