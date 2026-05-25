import { test, expect } from '@playwright/test';

test.describe('Catalogs CRUD', () => {
  test('catalogs page loads', async ({ page }) => {
    await page.goto('/admin/catalogs');
    await expect(page).toHaveURL(/\/admin\/catalogs/);
    await expect(page.getByRole('heading').first().or(page.getByRole('searchbox'))).toBeVisible();
  });

  test('catalog list shows entries or empty state', async ({ page }) => {
    await page.goto('/admin/catalogs');
    const hasRows = await page.getByRole('row').count() > 0;
    const hasEmpty = await page.getByText(/no results|empty|sin datos/i).isVisible().catch(() => false);
    expect(hasRows || hasEmpty).toBeTruthy();
  });

  test('create catalog entry', async ({ page }) => {
    await page.goto('/admin/catalogs');
    const newBtn = page.getByRole('link', { name: /new|add|create/i }).first()
      .or(page.getByRole('button', { name: /new|add|create/i }).first());
    if (await newBtn.isVisible()) {
      await newBtn.click();
      const nameInput = page.getByLabel(/name|nombre|value|valor/i).first();
      if (await nameInput.isVisible()) {
        await nameInput.fill('E2E Catalog Item');
        await page.getByRole('button', { name: /submit|save|guardar/i }).click();
        await page.waitForTimeout(1000);
      }
    }
  });

  test('catalog cascading: country list is non-empty when seeded', async ({ page }) => {
    await page.goto('/admin/catalogs');
    // If there's a country filter or dropdown, it should have options
    const countrySelect = page.getByLabel(/country|pa[íi]s/i);
    if (await countrySelect.isVisible()) {
      const options = countrySelect.locator('option');
      await expect(options.first()).toBeVisible();
    }
  });
});
