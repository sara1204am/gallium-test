/**
 * Portal onboarding wizard — E2E suite.
 *
 * The onboarding wizard is a full-screen 3-step form (not inside PortalShell).
 * The happy-path test (new beneficiary flow) is marked fixme because it
 * requires a fresh, uncompleted-onboarding portal session. UI-structural
 * tests run against the live app without auth.
 *
 * Priority flow (spec §5.3): signup-invited → onboarding → dashboard
 */
import { test, expect } from '@playwright/test';

// Use empty storage — onboarding renders its own auth check via the portal
// middleware; unauthenticated users are redirected to /portal/login.
test.use({ storageState: { cookies: [], origins: [] } });

test.describe('Portal onboarding wizard', () => {
  test('unauthenticated /portal/onboarding redirects to /portal/login', async ({ page }) => {
    await page.goto('/portal/onboarding');
    await expect(page).toHaveURL(/\/portal\/login/, { timeout: 10_000 });
  });

  // ── Tests requiring live auth session ──────────────────────────────────────

  test('new beneficiary lands on onboarding wizard after login', async ({ page }) => {
    test.fixme(true, 'Requires a seeded NEW beneficiary (onboardingCompleted=false) and live backend');
    // After logging in as a new beneficiary the API responds with next=/portal/onboarding.
    // The test verifies the wizard is rendered (step dots visible).
    await expect(page.locator('h1').filter({ hasText: /set up|get started|profile/i })).toBeVisible();
    await expect(page.locator('[style*="border-radius: 4px"]')).toHaveCount(3); // 3 StepDots
  });

  test('step 1: next button advances to step 2', async ({ page }) => {
    test.fixme(true, 'Requires authenticated new-beneficiary session');
    await page.goto('/portal/onboarding');
    // Step 1 fields.
    await page.getByLabel(/first name/i).fill('Jane');
    await page.getByLabel(/last name/i).fill('Doe');
    await page.getByRole('button', { name: /next/i }).click();
    // Step 2 should show the address field.
    await expect(page.getByLabel(/street/i)).toBeVisible({ timeout: 5_000 });
  });

  test('step 2: back button returns to step 1', async ({ page }) => {
    test.fixme(true, 'Requires authenticated new-beneficiary session');
    await page.goto('/portal/onboarding');
    // Advance to step 2.
    await page.getByLabel(/first name/i).fill('Jane');
    await page.getByLabel(/last name/i).fill('Doe');
    await page.getByRole('button', { name: /next/i }).click();
    await expect(page.getByLabel(/street/i)).toBeVisible();
    // Go back.
    await page.getByRole('button', { name: /back/i }).click();
    await expect(page.getByLabel(/first name/i)).toBeVisible({ timeout: 5_000 });
  });

  test('completing all 3 steps redirects to /portal', async ({ page }) => {
    test.fixme(true, 'Requires authenticated new-beneficiary session and live backend (POST /api/portal/onboarding/complete)');
    await page.goto('/portal/onboarding');

    // Step 1.
    await page.getByLabel(/first name/i).fill('Jane');
    await page.getByLabel(/last name/i).fill('Doe');
    await page.getByRole('button', { name: /next/i }).click();

    // Step 2.
    await expect(page.getByLabel(/street/i)).toBeVisible();
    await page.getByLabel(/street/i).fill('123 Main St');
    await page.getByRole('button', { name: /next/i }).click();

    // Step 3: fill emergency contact.
    await expect(page.getByText(/contact 1/i)).toBeVisible();
    await page.getByLabel(/contact name/i).fill('John Doe');
    await page.getByLabel(/relationship/i).fill('Spouse');
    await page.getByLabel(/contact phone/i).fill('+1-555-0100');
    await page.getByRole('button', { name: /complete/i }).click();

    await page.waitForURL('/portal', { timeout: 15_000 });
    await expect(page).toHaveURL('/portal');
  });

  test('skipping step 3 (emergency contacts) still completes onboarding', async ({ page }) => {
    test.fixme(true, 'Requires authenticated new-beneficiary session and live backend');
    await page.goto('/portal/onboarding');

    // Step 1.
    await page.getByLabel(/first name/i).fill('Jane');
    await page.getByLabel(/last name/i).fill('Doe');
    await page.getByRole('button', { name: /next/i }).click();

    // Step 2.
    await expect(page.getByLabel(/street/i)).toBeVisible();
    await page.getByLabel(/street/i).fill('123 Main St');
    await page.getByRole('button', { name: /next/i }).click();

    // Step 3: skip.
    await expect(page.getByRole('button', { name: /skip/i })).toBeVisible();
    await page.getByRole('button', { name: /skip/i }).click();

    await page.waitForURL('/portal', { timeout: 15_000 });
    await expect(page).toHaveURL('/portal');
  });

  test('step 1 next button is disabled without required first/last name', async ({ page }) => {
    test.fixme(true, 'Requires authenticated new-beneficiary session');
    await page.goto('/portal/onboarding');
    // Click next without filling required fields → RHF shows inline errors.
    await page.getByRole('button', { name: /next/i }).click();
    // Still on step 1 — street field from step 2 is not yet visible.
    await expect(page.getByLabel(/street/i)).toBeHidden();
    // At least one required-field error is visible.
    await expect(page.locator('.field-error, [aria-live="polite"]').first()).toBeVisible({
      timeout: 3_000,
    });
  });

  test('second emergency contact can be added and removed', async ({ page }) => {
    test.fixme(true, 'Requires authenticated new-beneficiary session');
    await page.goto('/portal/onboarding');

    // Navigate to step 3.
    await page.getByLabel(/first name/i).fill('Jane');
    await page.getByLabel(/last name/i).fill('Doe');
    await page.getByRole('button', { name: /next/i }).click();
    await page.getByLabel(/street/i).fill('123 Main St');
    await page.getByRole('button', { name: /next/i }).click();

    // Add second contact.
    const addBtn = page.getByRole('button', { name: /\+ add contact/i });
    await expect(addBtn).toBeVisible();
    await addBtn.click();
    await expect(page.getByText(/contact 2/i)).toBeVisible();

    // Remove second contact.
    await page.getByRole('button', { name: /remove contact/i }).click();
    await expect(page.getByText(/contact 2/i)).toBeHidden();
  });
});
