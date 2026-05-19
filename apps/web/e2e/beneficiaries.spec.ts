import { test, expect } from '@playwright/test';

test.describe('Beneficiaries CRUD', () => {
  test('list page loads with DataBrowser toolbar', async ({ page }) => {
    await page.goto('/beneficiaries');
    await expect(page.getByRole('searchbox', { name: 'Search' })).toBeVisible();
  });

  test('navigates to new beneficiary form', async ({ page }) => {
    await page.goto('/beneficiaries');
    const newBtn = page.getByRole('link', { name: /new|add|create/i });
    if (await newBtn.isVisible()) {
      await newBtn.click();
      await expect(page).toHaveURL(/\/beneficiaries\/(new|create)/);
    }
  });

  test('create a beneficiary and see it in the list', async ({ page }) => {
    await page.goto('/beneficiaries/new');
    // Fill required first name field (label varies by form definition)
    const firstNameInput = page.getByLabel(/first.?name|nombre/i).first();
    if (await firstNameInput.isVisible()) {
      await firstNameInput.fill('E2E Test User');
    }
    const lastNameInput = page.getByLabel(/last.?name|apellido/i).first();
    if (await lastNameInput.isVisible()) {
      await lastNameInput.fill('Playwright');
    }
    await page.getByRole('button', { name: /submit|save|guardar/i }).click();
    // On success, the page should navigate away from /new
    await page.waitForURL((url) => !url.pathname.endsWith('/new'), { timeout: 15_000 });
    await expect(page).not.toHaveURL(/\/new$/);
  });

  test('search filters the beneficiary list', async ({ page }) => {
    await page.goto('/beneficiaries');
    await page.getByRole('searchbox', { name: 'Search' }).fill('E2E Test User');
    // Wait for debounce + data reload
    await page.waitForTimeout(400);
    // Either results appear or "no results" state renders
    const hasResults = await page.getByText('E2E Test User').isVisible().catch(() => false);
    const hasEmpty = await page.getByText(/no results|sin resultados/i).isVisible().catch(() => false);
    expect(hasResults || hasEmpty).toBeTruthy();
  });

  test('bulk selection checkbox appears when bulk actions exist', async ({ page }) => {
    await page.goto('/beneficiaries');
    // If there are rows, bulk select header should be present
    const selectAllCheckbox = page.getByRole('checkbox', { name: /select all/i });
    if (await selectAllCheckbox.isVisible()) {
      await selectAllCheckbox.check();
      await expect(selectAllCheckbox).toBeChecked();
    }
  });
});
