/**
 * Portal forms — E2E suite.
 *
 * Covers: pending/submitted/reviewed tabs, "Fill in" button → FormFillModal,
 * and the submit confirmation flow.
 *
 * Priority flow from spec §5.3:
 *   fill & submit a form (draft → confirm → submitted)
 *
 * All tests that hit the real API are marked fixme.
 */
import { test, expect } from '@playwright/test';

test.use({ storageState: { cookies: [], origins: [] } });

test.describe('Portal forms page', () => {
  test.beforeEach(async ({ page }) => {
    test.fixme(true, 'Requires authenticated portal session and live backend');
    await page.goto('/portal/forms');
  });

  // ── Page structure ──────────────────────────────────────────────────────────

  test('renders the page heading', async ({ page }) => {
    await expect(
      page.getByRole('heading', { level: 1, name: /forms/i }),
    ).toBeVisible();
  });

  test('three tabs are rendered: pending, submitted, reviewed', async ({ page }) => {
    const tabs = page.getByRole('tab');
    await expect(tabs).toHaveCount(3);
    await expect(page.getByRole('tab', { name: /pending/i })).toBeVisible();
    await expect(page.getByRole('tab', { name: /submitted/i })).toBeVisible();
    await expect(page.getByRole('tab', { name: /reviewed/i })).toBeVisible();
  });

  // ── Tab navigation ──────────────────────────────────────────────────────────

  test('clicking submitted tab loads submitted forms', async ({ page }) => {
    test.fixme(true, 'Requires seeded form assignments in DB');
    await page.getByRole('tab', { name: /submitted/i }).click();
    // The query key changes to ['portal-forms','submitted'].
    // Either results or an empty-state appear.
    await expect(
      page.locator('[data-form-card], .empty-state, [data-empty-state]').first(),
    ).toBeVisible({ timeout: 10_000 });
  });

  test('clicking reviewed tab loads reviewed forms', async ({ page }) => {
    test.fixme(true, 'Requires seeded form assignments in DB');
    await page.getByRole('tab', { name: /reviewed/i }).click();
    await expect(
      page.locator('[data-form-card], .empty-state, [data-empty-state]').first(),
    ).toBeVisible({ timeout: 10_000 });
  });

  // ── Empty state ─────────────────────────────────────────────────────────────

  test('empty state is shown when no forms are assigned', async ({ page }) => {
    test.fixme(true, 'Requires a beneficiary with no pending form assignments');
    await expect(
      page.getByText(/no forms|nothing here|no assignments/i),
    ).toBeVisible({ timeout: 10_000 });
  });

  // ── Form fill modal ─────────────────────────────────────────────────────────

  test('"Fill in" button on a pending form opens FormFillModal', async ({ page }) => {
    test.fixme(true, 'Requires seeded pending form assignment in DB');
    // The AssignmentCard for pending forms shows a "Fill in" button.
    const fillBtn = page.getByRole('button', { name: /fill in/i }).first();
    await expect(fillBtn).toBeVisible({ timeout: 10_000 });
    await fillBtn.click();
    // FormFillModal renders as a dialog.
    await expect(page.getByRole('dialog').first()).toBeVisible({ timeout: 5_000 });
  });

  test('FormFillModal can be closed via Escape', async ({ page }) => {
    test.fixme(true, 'Requires seeded pending form assignment in DB');
    await page.getByRole('button', { name: /fill in/i }).first().click();
    const modal = page.getByRole('dialog').first();
    await expect(modal).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(modal).toBeHidden({ timeout: 5_000 });
  });

  test('submitting a form in the modal shows a confirmation dialog', async ({ page }) => {
    test.fixme(true, 'Requires seeded pending form assignment in DB + full form fill via GA10Forms');
    await page.getByRole('button', { name: /fill in/i }).first().click();
    const modal = page.getByRole('dialog').first();
    await expect(modal).toBeVisible();
    // Find and click the submit button inside the form.
    await modal.getByRole('button', { name: /submit/i }).click();
    // A confirmation dialog should appear before the actual submission.
    await expect(
      page.getByRole('dialog').filter({ hasText: /confirm|are you sure/i }),
    ).toBeVisible({ timeout: 5_000 });
  });

  test('confirming submission closes the modal and refreshes the list', async ({ page }) => {
    test.fixme(true, 'Requires seeded pending form assignment + full form fill');
    await page.getByRole('button', { name: /fill in/i }).first().click();
    const modal = page.getByRole('dialog').first();
    await expect(modal).toBeVisible();
    await modal.getByRole('button', { name: /submit/i }).click();
    const confirm = page.getByRole('dialog').filter({ hasText: /confirm|are you sure/i });
    await expect(confirm).toBeVisible();
    await confirm.getByRole('button', { name: /confirm|yes/i }).click();
    await expect(modal).toBeHidden({ timeout: 10_000 });
    // The form should no longer appear in pending (moved to submitted).
  });

  // ── Submitted/reviewed forms show View button not Fill in ──────────────────

  test('submitted forms show "View responses" not "Fill in"', async ({ page }) => {
    test.fixme(true, 'Requires seeded submitted form assignment in DB');
    await page.getByRole('tab', { name: /submitted/i }).click();
    await expect(page.getByRole('button', { name: /view responses/i }).first()).toBeVisible({
      timeout: 10_000,
    });
    await expect(page.getByRole('button', { name: /fill in/i })).toBeHidden();
  });
});
