// Functional E2E for the rebuilt /admin/alerts module.
//
// Run via the dedicated config (recommended — targets the running dev server):
//   pnpm exec playwright test --config=playwright.alerts.config.ts e2e/alerts.spec.ts
// Or via the default config:
//   E2E_BASE_URL=http://localhost:3650 pnpm exec playwright test e2e/alerts.spec.ts
//
// Auth: the `e2e`/`alerts` Playwright project injects the admin storageState
// produced by auth.setup.ts (admin@ga10.local / Admin123!Admin), so tests just
// `page.goto`. The alerts seed (14 alerts, 4 templates, demo read-receipt
// users) is already present in the dev DB — see prisma/seed-alerts.ts.
//
// Adaptations vs. the prototype/backup:
//  - Create + detail are full-page routes (router.push), NOT intercepting
//    modals: the "Create alert" control is a <button>, and clicking it lands on
//    /admin/alerts/new with the AlertForm; the create submit reads
//    "Save as draft" / "Save & send".
//  - View toggle buttons read "Table" / "Cards" (text, not glyphs).
//  - Filter <select>s expose aria-labels Type / Priority / Status.
//  - Bulk delete uses a PrimeReact ConfirmDialog (.p-confirm-dialog); the spec
//    opens it then cancels (non-destructive) so the seed is preserved.

import { test, expect, type Page } from '@playwright/test';

const SENT_ALERT = 'Quarterly compliance review begins Monday';

async function gotoList(page: Page) {
  await page.goto('/admin/alerts');
  await expect(page).toHaveURL(/\/admin\/alerts/);
  // Wait for the table (default view) and at least one seeded row.
  await expect(page.getByRole('table')).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText(SENT_ALERT).first()).toBeVisible({ timeout: 15_000 });
}

test.describe('Alerts — list', () => {
  test.beforeEach(async ({ page }) => {
    await gotoList(page);
  });

  test('renders seeded alerts in the table view by default', async ({ page }) => {
    await expect(page.getByRole('table')).toBeVisible();
    // Header row + several seeded data rows.
    const rows = page.getByRole('row');
    expect(await rows.count()).toBeGreaterThan(1);
    await expect(page.getByText(SENT_ALERT).first()).toBeVisible();
  });

  test('type filter narrows the request to ?type=3 (warning)', async ({ page }) => {
    const listReq = page.waitForRequest(
      (r) => r.url().includes('/api/admin/alerts') && r.url().includes('type=3'),
      { timeout: 8_000 },
    );
    await page.getByRole('combobox', { name: /^type$/i }).selectOption('3');
    await listReq;
  });

  test('status filter narrows the request to ?sent=true', async ({ page }) => {
    const listReq = page.waitForRequest(
      (r) => r.url().includes('/api/admin/alerts') && r.url().includes('sent=true'),
      { timeout: 8_000 },
    );
    await page.getByRole('combobox', { name: /^status$/i }).selectOption('sent');
    await listReq;
  });

  test('debounced search sends the query string', async ({ page }) => {
    const listReq = page.waitForRequest(
      (r) => r.url().includes('/api/admin/alerts') && r.url().includes('search=compliance'),
      { timeout: 8_000 },
    );
    await page.getByPlaceholder(/search alerts/i).fill('compliance');
    await listReq;
  });

  test('view toggle switches between Table and Cards', async ({ page }) => {
    await expect(page.getByRole('table')).toBeVisible();
    await page.getByRole('button', { name: /^Cards$/ }).click();
    await expect(page.getByRole('table')).toBeHidden();
    await page.getByRole('button', { name: /^Table$/ }).click();
    await expect(page.getByRole('table')).toBeVisible();
  });
});

test.describe('Alerts — create', () => {
  test('opens the create form and validates required fields', async ({ page }) => {
    await gotoList(page);
    // The header "Create alert" button navigates to the full-page form.
    await page.getByRole('button', { name: /create alert/i }).first().click();
    await expect(page).toHaveURL(/\/admin\/alerts\/new/);

    await expect(page.getByPlaceholder(/scheduled maintenance this weekend/i)).toBeVisible();
    await expect(page.getByPlaceholder(/write the alert message/i)).toBeVisible();

    // Submitting empty surfaces validation and does not navigate away.
    await page.getByRole('button', { name: /save as draft/i }).click();
    await expect(page.getByText(/title is required/i)).toBeVisible();
    await expect(page.getByText(/message is required/i)).toBeVisible();
    await expect(page).toHaveURL(/\/admin\/alerts\/new/);
  });

  test('template picker pre-fills the title and message', async ({ page }) => {
    await page.goto('/admin/alerts/new');
    await expect(page.getByPlaceholder(/scheduled maintenance this weekend/i)).toBeVisible();

    const templateSelect = page.getByRole('combobox', { name: /^template$/i });
    // The template list loads async; wait until at least one non-blank option
    // (a seeded template) is present before reading the values.
    await expect(async () => {
      const count = await templateSelect.locator('option').count();
      expect(count).toBeGreaterThan(1);
    }).toPass({ timeout: 10_000 });

    const optionValues = await templateSelect
      .locator('option')
      .evaluateAll((opts) => opts.map((o) => (o as HTMLOptionElement).value).filter(Boolean));
    test.skip(optionValues.length === 0, 'No seeded templates available');
    await templateSelect.selectOption(optionValues[0]);

    await expect(page.getByPlaceholder(/scheduled maintenance this weekend/i)).not.toHaveValue('');
    await expect(page.getByPlaceholder(/write the alert message/i)).not.toHaveValue('');
  });
});

test.describe('Alerts — detail', () => {
  test('a sent alert opens its detail with read receipts', async ({ page }) => {
    await gotoList(page);
    await page.getByText(SENT_ALERT).first().click();
    await expect(page).toHaveURL(/\/admin\/alerts\/[^/]+$/);

    // Read-receipts section + at least one seeded recipient name.
    await expect(page.getByText(/read receipts/i)).toBeVisible({ timeout: 10_000 });
    await expect(page.getByText('Sofia Marchetti')).toBeVisible({ timeout: 10_000 });
    // Sent alerts hide the Edit / Send-now actions.
    await expect(page.getByRole('button', { name: /^send now$/i })).toHaveCount(0);
  });
});

test.describe('Alerts — bulk', () => {
  test('selects rows, opens the bulk-delete confirm, and cancels (non-destructive)', async ({
    page,
  }) => {
    await gotoList(page);

    // Select all loaded rows via the header checkbox.
    await page.getByRole('checkbox', { name: /select all/i }).click();
    await expect(page.getByText(/\d+ selected/)).toBeVisible();

    // Open the bulk-delete confirm.
    await page
      .locator('.g-bulkbar')
      .getByRole('button', { name: /^delete$/i })
      .click();

    // A confirm dialog with a "Delete … alert(s)?" header appears. (PrimeReact's
    // global confirmDialog() drives every mounted ConfirmDialog host, so more
    // than one dialog node can render the same content — act on the first.)
    const dialog = page.getByRole('dialog').filter({ hasText: /delete \d+ alert/i }).first();
    await expect(dialog).toBeVisible({ timeout: 5_000 });

    // We deliberately do NOT accept the confirm — the bulk delete never fires,
    // so the seed is left intact. Reload to discard the (stacked PrimeReact)
    // dialog state and assert the alert is still present (nothing was deleted).
    await page.reload();
    await expect(page.getByRole('table')).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText(SENT_ALERT).first()).toBeVisible({ timeout: 15_000 });
  });
});

test.describe('Alerts — API auth guards', () => {
  test('bulk-delete endpoint rejects a CSRF-less / invalid POST', async ({ request }) => {
    const r = await request.post('/api/admin/alerts/bulk-delete', { data: { ids: ['x'] } });
    // 400 (validation) / 401 (unauth) / 403 (csrf) are all acceptable rejections.
    expect([400, 401, 403]).toContain(r.status());
  });
});
