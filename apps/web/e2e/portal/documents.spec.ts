/**
 * Portal documents — E2E suite.
 *
 * Covers: list view, upload modal, grid/list toggle, and document drawer
 * delete flow.  All tests require an authenticated portal session + live
 * backend; they are marked fixme accordingly.
 *
 * Priority flow from spec §5.3:
 *   upload a document → pending → (staff) approve → notification
 */
import { test, expect } from '@playwright/test';

test.use({ storageState: { cookies: [], origins: [] } });

test.describe('Portal documents page', () => {
  test.beforeEach(async ({ page }) => {
    test.fixme(true, 'Requires authenticated portal session and live backend');
    await page.goto('/portal/documents');
  });

  // ── Page structure ──────────────────────────────────────────────────────────

  test('renders the page heading and upload button', async ({ page }) => {
    await expect(page.getByRole('heading', { level: 1, name: /documents/i })).toBeVisible();
    await expect(page.getByRole('button', { name: /upload/i })).toBeVisible();
  });

  test('category filter select is rendered', async ({ page }) => {
    await expect(
      page.getByRole('combobox', { name: /category/i }),
    ).toBeVisible();
  });

  test('grid/list toggle (Segmented control) is rendered', async ({ page }) => {
    // Segmented renders two option buttons (list and grid icons).
    const segmented = page.locator('.segmented, [data-segmented]').first();
    await expect(segmented).toBeVisible();
  });

  // ── Document list ───────────────────────────────────────────────────────────

  test('document list shows uploaded documents', async ({ page }) => {
    test.fixme(true, 'Requires seeded documents for the test beneficiary in DB');
    // At least one document row should be visible in the list view.
    await expect(page.locator('table tbody tr, [data-doc-row]').first()).toBeVisible({
      timeout: 10_000,
    });
  });

  test('empty state renders when no documents exist', async ({ page }) => {
    test.fixme(true, 'Requires a beneficiary with no documents in DB');
    await expect(page.getByText(/no documents|nothing here/i)).toBeVisible({ timeout: 10_000 });
  });

  // ── Grid/list toggle ────────────────────────────────────────────────────────

  test('switching to grid view renders document cards', async ({ page }) => {
    test.fixme(true, 'Requires seeded documents in DB');
    // The Segmented control options have icons; we click the second (grid).
    const toggleButtons = page.locator('.segmented button, [role="tab"]');
    await toggleButtons.nth(1).click(); // grid is the second option
    // Grid items are in a CSS grid container.
    await expect(
      page.locator('[style*="grid-template-columns"], .doc-grid-card').first(),
    ).toBeVisible({ timeout: 5_000 });
  });

  test('switching back to list view shows the table', async ({ page }) => {
    test.fixme(true, 'Requires seeded documents in DB');
    const toggleButtons = page.locator('.segmented button, [role="tab"]');
    // Switch to grid first.
    await toggleButtons.nth(1).click();
    // Switch back to list.
    await toggleButtons.nth(0).click();
    // List table header row should be visible.
    await expect(page.getByRole('columnheader', { name: /name/i })).toBeVisible({
      timeout: 5_000,
    });
  });

  // ── Upload modal ────────────────────────────────────────────────────────────

  test('upload button opens the upload modal', async ({ page }) => {
    await page.getByRole('button', { name: /upload/i }).click();
    // UploadModal is rendered with a dialog role or a modal wrapper.
    await expect(
      page.getByRole('dialog').filter({ hasText: /upload/i }).first(),
    ).toBeVisible({ timeout: 5_000 });
  });

  test('upload modal validates file type (rejects invalid types)', async ({ page }) => {
    test.fixme(true, 'Requires UploadModal to implement client-side type validation');
    await page.getByRole('button', { name: /upload/i }).click();
    const dialog = page.getByRole('dialog').filter({ hasText: /upload/i }).first();
    // Attempt to "upload" an .exe file — the client should reject it.
    const [fileChooser] = await Promise.all([
      page.waitForEvent('filechooser'),
      dialog.getByRole('button', { name: /choose file|browse|select/i }).click(),
    ]);
    await fileChooser.setFiles({
      name: 'malicious.exe',
      mimeType: 'application/x-msdownload',
      buffer: Buffer.from('MZ'),
    });
    await expect(dialog.getByRole('alert').filter({ hasText: /type|format|not allowed/i })).toBeVisible({
      timeout: 5_000,
    });
  });

  test('upload modal validates file size (rejects >10MB)', async ({ page }) => {
    test.fixme(true, 'Requires UploadModal to implement client-side size validation');
    await page.getByRole('button', { name: /upload/i }).click();
    const dialog = page.getByRole('dialog').filter({ hasText: /upload/i }).first();
    // Create a 11MB buffer (exceeds the 10MB limit in spec §5.1).
    const bigBuffer = Buffer.alloc(11 * 1024 * 1024, 'x');
    const [fileChooser] = await Promise.all([
      page.waitForEvent('filechooser'),
      dialog.getByRole('button', { name: /choose file|browse|select/i }).click(),
    ]);
    await fileChooser.setFiles({
      name: 'toobig.pdf',
      mimeType: 'application/pdf',
      buffer: bigBuffer,
    });
    await expect(dialog.getByRole('alert').filter({ hasText: /size|too large|10 mb/i })).toBeVisible({
      timeout: 5_000,
    });
  });

  test('upload modal can be closed', async ({ page }) => {
    await page.getByRole('button', { name: /upload/i }).click();
    const dialog = page.getByRole('dialog').filter({ hasText: /upload/i }).first();
    await expect(dialog).toBeVisible({ timeout: 5_000 });
    // Close via ESC or close button.
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden({ timeout: 5_000 });
  });

  // ── Document drawer / delete ────────────────────────────────────────────────

  test('clicking a document row opens the detail drawer', async ({ page }) => {
    test.fixme(true, 'Requires seeded documents in DB');
    // Click the first document in the list.
    await page.locator('[data-doc-row], table tbody tr').first().click();
    // DocumentDrawer should open (it is a slide-in panel / Drawer component).
    await expect(
      page.getByRole('dialog').filter({ hasText: /download|delete/i }).first(),
    ).toBeVisible({ timeout: 5_000 });
  });

  test('delete button in drawer triggers a confirmation', async ({ page }) => {
    test.fixme(true, 'Requires seeded documents in DB');
    await page.locator('[data-doc-row], table tbody tr').first().click();
    const drawer = page.getByRole('dialog').filter({ hasText: /download|delete/i }).first();
    await expect(drawer).toBeVisible();
    await drawer.getByRole('button', { name: /delete/i }).click();
    // The DocumentDrawer shows a confirm button before actually deleting.
    await expect(drawer.getByRole('button', { name: /confirm|yes, delete/i })).toBeVisible({
      timeout: 3_000,
    });
  });

  test('cancelling delete keeps the drawer open', async ({ page }) => {
    test.fixme(true, 'Requires seeded documents in DB');
    await page.locator('[data-doc-row], table tbody tr').first().click();
    const drawer = page.getByRole('dialog').filter({ hasText: /download|delete/i }).first();
    await expect(drawer).toBeVisible();
    await drawer.getByRole('button', { name: /delete/i }).click();
    // Cancel the confirmation.
    const cancelBtn = drawer.getByRole('button', { name: /cancel/i });
    if (await cancelBtn.isVisible()) {
      await cancelBtn.click();
    } else {
      await page.keyboard.press('Escape');
    }
    await expect(drawer).toBeVisible({ timeout: 3_000 });
  });
});
