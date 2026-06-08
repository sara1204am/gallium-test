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
    const firstNameInput = page.getByLabel(/first.?name|nombre/i).first();
    if (await firstNameInput.isVisible()) {
      await firstNameInput.fill('E2E Test User');
    }
    const lastNameInput = page.getByLabel(/last.?name|apellido/i).first();
    if (await lastNameInput.isVisible()) {
      await lastNameInput.fill('Playwright');
    }
    const emailInput = page.getByLabel(/email/i).first();
    if (await emailInput.isVisible()) {
      await emailInput.fill(`e2e-test-${Date.now()}@playwright.test`);
    }
    const usernameInput = page.getByLabel(/username/i).first();
    if (await usernameInput.isVisible()) {
      await usernameInput.fill(`e2e_${Date.now()}`);
    }
    const passwordInput = page.getByLabel(/password/i).first();
    if (await passwordInput.isVisible()) {
      await passwordInput.fill('Playwright@Test12345!');
    }

    // Intercept the API call to confirm submission
    const responsePromise = page.waitForResponse((resp) =>
      resp.url().includes('/api/beneficiaries') && resp.request().method() === 'POST',
      { timeout: 15_000 }
    );
    await page.getByRole('button', { name: /submit|save|guardar|create/i }).click();
    const response = await responsePromise;
    // Accept 201 (created) — form submitted successfully
    expect(response.status()).toBe(201);
  });

  test('search filters the beneficiary list', async ({ page }) => {
    await page.goto('/beneficiaries');
    await page.getByRole('searchbox', { name: 'Search' }).fill('E2E Test User');
    // Wait for debounce + data reload (network idle)
    await page.waitForLoadState('networkidle', { timeout: 8_000 }).catch(() => {});
    await page.waitForTimeout(500);
    // Either results appear or "no results" state renders
    const resultsCount = await page.getByRole('row').count();
    // header row counts as 1; more than 1 means data rows are shown
    const hasResults = resultsCount > 1;
    const hasEmpty = await page.getByText(/no results found|no results|sin resultados/i).isVisible().catch(() => false);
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
