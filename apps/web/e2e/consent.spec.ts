import { expect, test } from '@playwright/test';

// Unified consent module — admin smoke + visual. Uses the shared admin
// storageState (auth.setup.ts). The seed provides an active staff-1.0 agreement.
// AI-driven flows are excluded here (they require a live LLM); content authoring
// is covered by the unit/component suites.

test.describe('Consent — admin', () => {
  test('list renders Staff/Subjects tabs + New agreement', async ({ page }) => {
    await page.goto('/admin/consent');
    await expect(page.getByRole('heading', { name: 'Consents' })).toBeVisible();
    await expect(page.getByRole('button', { name: /Staff/ })).toBeVisible();
    await expect(page.getByRole('button', { name: /Subjects/ })).toBeVisible();
    await expect(page.getByTestId('consent-new-btn')).toBeVisible();
    await expect(page).toHaveScreenshot('consent-list-staff.png', {
      maxDiffPixelRatio: 0.01,
      threshold: 0.1,
    });
  });

  test('wizard validates version id and advances to the translation step', async ({ page }) => {
    await page.goto('/admin/consent/new?audience=subject');
    // Empty version → inline error, stays on step 1.
    await page.getByTestId('wizard-continue').click();
    await expect(page.getByText(/version identifier is required/i)).toBeVisible();
    // Valid version → advances to step 2 (translation editor visible).
    await page.getByTestId('wizard-version-input').fill('subject-9.0');
    await page.getByTestId('wizard-continue').click();
    await expect(page.getByText(/Default translation/i)).toBeVisible();
  });
});
