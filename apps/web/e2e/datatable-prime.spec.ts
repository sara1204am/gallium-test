import { test, expect } from '@playwright/test';

test.describe('DataTable PrimeReact', () => {
  test.use({ storageState: 'e2e/.auth/admin.json' });

  test('paginator renders after switching to paginate mode', async ({ page }) => {
    await page.goto('/admin/logs');
    await page.waitForSelector('.p-datatable', { timeout: 10_000 });
    await page.waitForTimeout(1000);

    // Verify the PrimeReact DataTable is rendered
    const dataTable = page.locator('.p-datatable');
    await expect(dataTable).toBeVisible({ timeout: 5_000 });

    // The paginator should NOT be visible initially (infinite mode is default)
    const paginator = page.locator('.p-paginator');
    await expect(paginator).toHaveCount(0);

    // Click the settings gear icon in the toolbar
    await page.locator('.g-iconbtn').filter({ hasText: '' }).first().click();
    await page.waitForTimeout(300);

    // The settings menu should be open with "Pagination" option
    const paginationOpt = page.getByRole('menuitem', { name: /pagination/i });
    await expect(paginationOpt).toBeVisible({ timeout: 3_000 });

    // Click "Pagination" to switch to paginate mode
    await paginationOpt.click();
    await page.waitForTimeout(500);

    // After switching, check the footer area for paginator
    // The paginator is inside the footer div with class g-paginate
    const footer = page.locator('[class*="g-paginate"]');
    await expect(footer).toBeVisible({ timeout: 3_000 });

    // Check that paginator is now visible
    await expect(paginator).toBeVisible({ timeout: 5_000 });
  });

  test('table renders with PrimeReact classes', async ({ page }) => {
    await page.goto('/admin/logs');
    await page.waitForSelector('.p-datatable', { timeout: 10_000 });
    await page.waitForTimeout(2000);

    // Check data table structure
    const dataTable = page.locator('.p-datatable');
    await expect(dataTable).toBeVisible();

    // Verify header columns exist
    const headers = page.locator('.p-datatable-thead > tr > th');
    await expect(headers.first()).toBeVisible({ timeout: 5_000 });
  });
});
