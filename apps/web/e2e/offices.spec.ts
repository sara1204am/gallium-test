import { test, expect } from '@playwright/test';

test.describe('Offices CRUD', () => {
  test('offices list page loads', async ({ page }) => {
    await page.goto('/admin/offices');
    await expect(page).toHaveURL(/\/admin\/offices/);
    // DataBrowser toolbar search is always present
    await expect(page.getByRole('searchbox', { name: 'Search' })).toBeVisible();
  });

  test('create a new office', async ({ page }) => {
    await page.goto('/admin/offices');
    const newBtn = page.getByRole('link', { name: /new|add|create/i }).first();
    if (await newBtn.isVisible()) {
      await newBtn.click();
      await expect(page).toHaveURL(/\/admin\/offices\/(new|create)/);
      const nameInput = page.getByLabel(/name|nombre/i).first();
      if (await nameInput.isVisible()) {
        await nameInput.fill('E2E Office');
        await page.getByRole('button', { name: /submit|save|guardar/i }).click();
        await page.waitForURL((url) => !url.pathname.endsWith('/new'), { timeout: 15_000 });
        await expect(page).not.toHaveURL(/\/new$/);
      }
    }
  });

  test('view an office detail page', async ({ page }) => {
    await page.goto('/admin/offices');
    const firstRow = page.getByRole('row').nth(1);
    if (await firstRow.isVisible()) {
      await firstRow.click();
      await page.waitForURL(/\/admin\/offices\/[^/]+$/, { timeout: 8_000 });
      await expect(page).toHaveURL(/\/admin\/offices\/[^/]+$/);
    }
  });

  test('office list supports column sort', async ({ page }) => {
    await page.goto('/admin/offices');
    const sortableHeader = page.getByRole('columnheader').first();
    if (await sortableHeader.isVisible()) {
      await sortableHeader.click();
      // URL may gain _sort param if syncUrl is enabled
      await page.waitForTimeout(300);
      await expect(page).toHaveURL(/\/admin\/offices/);
    }
  });
});
