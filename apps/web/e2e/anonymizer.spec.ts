import { test, expect, type Page } from '@playwright/test';

// E2E suite for the refactored Anonymizer module (individual + bulk).
//
// Adaptations vs. the prototype spec (Anonymizer-Spec.md §4):
//  - Routes are `/admin/anonymizer` and `/admin/anonymizer/bulk`.
//  - Auth is real (admin@ga10.local storageState from auth.setup.ts).
//  - Confirmation uses the shared PrimeReact confirmDialog (`.p-confirm-dialog`).
//  - The destructive job runs through a real BullMQ worker + WebSocket; the
//    happy-path completion (CF-01) therefore requires the worker + Redis running.
//    Tests that need the worker are tagged `@worker` and guarded so the suite
//    stays green for the deterministic, worker-free flows (render, search →
//    detect → step 2, grace-cancel CF-02, bulk selection) when run against
//    `pnpm dev` alone.
//
// Run full happy-path locally with the worker up and:
//   E2E_BASE_URL=http://localhost:3650 pnpm --filter @ga10/web test:e2e

async function gotoAnonymizer(page: Page) {
  await page.goto('/admin/anonymizer');
  await expect(page).toHaveURL(/\/admin\/anonymizer/);
  await expect(page.getByTestId('audit-table')).toBeVisible({ timeout: 15_000 });
}

/** Drive step 1 → step 2 for the first beneficiary match. Returns false if no data. */
async function detectFirstBeneficiary(page: Page): Promise<boolean> {
  await page.getByTestId('entity-type-select').selectOption('beneficiary');
  // Search needs ≥2 chars; "demo" matches the seeded *@demo.local beneficiaries.
  await page.getByTestId('entity-search-input').fill('demo');
  const firstResult = page.locator('[data-testid^="entity-result-"]').first();
  try {
    await firstResult.waitFor({ state: 'visible', timeout: 12_000 });
  } catch {
    return false; // empty DB — skip data-dependent assertions
  }
  await firstResult.click();
  await page.getByTestId('detect-btn').click();
  await expect(page.locator('[data-testid^="field-row-"]').first()).toBeVisible({ timeout: 10_000 });
  return true;
}

test.describe('Anonymizer · individual', () => {
  test.beforeEach(async ({ page }) => {
    await gotoAnonymizer(page);
  });

  test('renders stats, form and audit log', async ({ page }) => {
    await expect(page.getByTestId('stat-total')).toBeVisible();
    await expect(page.getByTestId('stat-rate')).toBeVisible();
    await expect(page.getByTestId('entity-type-select')).toBeVisible();
    await expect(page.getByTestId('audit-table')).toBeVisible();
  });

  test('CF-05 partial · AI toggle reveals the privacy warning', async ({ page }) => {
    await expect(page.getByTestId('ai-warning-banner')).toHaveCount(0);
    await page.getByTestId('ai-toggle').click();
    await expect(page.getByTestId('ai-warning-banner')).toBeVisible();
  });

  test('CF-06 · search → detect → step 2 with field selection + templates', async ({ page }) => {
    const ok = await detectFirstBeneficiary(page);
    test.skip(!ok, 'no seeded beneficiaries');
    // applying the "full" template selects every field row.
    await page.getByTestId('template-chip-full').click();
    const rows = page.locator('[data-testid^="field-checkbox-"]');
    const count = await rows.count();
    for (let i = 0; i < count; i += 1) {
      await expect(rows.nth(i)).toHaveAttribute('aria-checked', 'true');
    }
    // Execute is super_admin-only; the default storageState is a plain admin, so
    // the run is gated: read-only notice + disabled button even with a selection.
    await expect(page.getByTestId('anonymizer-readonly-notice')).toBeVisible();
    await expect(page.getByTestId('anonymize-btn')).toBeDisabled();
  });

  test('CF-08 · anonymize disabled with zero fields', async ({ page }) => {
    const ok = await detectFirstBeneficiary(page);
    test.skip(!ok, 'no seeded beneficiaries');
    const boxes = page.locator('[data-testid^="field-checkbox-"]');
    const n = await boxes.count();
    for (let i = 0; i < n; i += 1) {
      if ((await boxes.nth(i).getAttribute('aria-checked')) === 'true') await boxes.nth(i).click();
    }
    await expect(page.getByTestId('anonymize-btn')).toBeDisabled();
  });

  test('CF-09 · preset preview loads on hover and shows error state on failure', async ({ page }) => {
    const ok = await detectFirstBeneficiary(page);
    test.skip(!ok, 'no seeded beneficiaries');
    // Select firstName to reveal the rule pill
    const cb = page.getByTestId('field-checkbox-firstName');
    if ((await cb.getAttribute('aria-checked')) !== 'true') await cb.click();
    // Open the popover
    await page.getByTestId('field-rule-firstName-trigger').click();
    const popover = page.getByTestId('field-rule-firstName-popover');
    await expect(popover).toBeVisible();
    // Hover over "Random UUID" — preview should appear
    await popover.getByRole('option', { name: /Random UUID/i }).hover();
    const previewCode = popover.locator('code');
    await expect(previewCode).toBeVisible({ timeout: 5_000 });
    const text = await previewCode.textContent();
    expect(text?.length).toBeGreaterThan(0);
    // Close popover
    await page.keyboard.press('Escape');
    await expect(popover).toHaveCount(0);
    // Test error state: mock the preview endpoint to 500
    await page.route(
      (url) => url.pathname === '/api/admin/anonymizer/presets' && url.searchParams.get('preview') === '1' && url.searchParams.get('rule') === 'string.uuid',
      async (route) => {
        await route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ error: { code: 'internal' } }) });
      },
    );
    await page.getByTestId('field-rule-firstName-trigger').click();
    await expect(page.getByTestId('field-rule-firstName-popover')).toBeVisible({ timeout: 3_000 });
    await page.getByTestId('field-rule-firstName-popover').getByRole('option', { name: /Random UUID/i }).hover();
    await expect(popover.locator('.pi-exclamation-triangle')).toBeVisible({ timeout: 5_000 });
  });

  test('CF-02 · cancel during the grace period — no job enqueued', async ({ page }) => {
    const ok = await detectFirstBeneficiary(page);
    test.skip(!ok, 'no seeded beneficiaries');
    // Reaching grace requires executing, which is super_admin-only (button gated).
    test.skip(await page.getByTestId('anonymizer-readonly-notice').isVisible(), 'session is not super_admin');
    await page.getByTestId('anonymize-btn').click();
    // PrimeReact confirmDialog → accept.
    await page.locator('.p-confirm-dialog .p-confirm-dialog-accept').click();
    await expect(page.getByTestId('grace-banner')).toBeVisible();
    await page.getByTestId('grace-cancel-btn').click();
    await expect(page.getByTestId('grace-banner')).toHaveCount(0);
    await expect(page.getByTestId('job-progress')).toHaveCount(0);
  });

  test('@worker CF-01 · happy path redacts and records an audit row', async ({ page }) => {
    // Opt-in: needs a super_admin user (execute is super_admin-only) AND the
    // BullMQ worker + Redis running. Run with E2E_ANONYMIZER_WORKER=1 and a
    // super_admin storageState. The default seed has no super_admin, so skip.
    test.skip(process.env.E2E_ANONYMIZER_WORKER !== '1', 'requires super_admin + worker (opt-in)');
    const ok = await detectFirstBeneficiary(page);
    test.skip(!ok, 'no seeded beneficiaries');
    test.skip(await page.getByTestId('anonymizer-readonly-notice').isVisible(), 'session is not super_admin');
    await page.getByTestId('anonymize-btn').click();
    await page.locator('.p-confirm-dialog .p-confirm-dialog-accept').click();
    await expect(page.getByTestId('grace-banner')).toBeVisible();
    await expect(page.getByTestId('job-progress')).toBeVisible({ timeout: 8_000 });
    // Needs the worker to finish for the DONE label; allow generous time.
    await expect(page.getByTestId('job-status-label')).toHaveText(/Completed|Completado/, { timeout: 30_000 });
  });
});

/** Select the first eligible row on the active table, open the field dialog,
 *  tick one field, and close it. Leaves the table "configured" (≥1 row + ≥1 field). */
async function configureActiveTable(page: Page, fieldTestId = 'bulk-field-firstName'): Promise<boolean> {
  const firstRow = page.locator('[data-testid^="row-checkbox-"]').first();
  await firstRow.waitFor({ state: 'visible', timeout: 10_000 }).catch(() => {});
  if ((await firstRow.count()) === 0) return false;
  await firstRow.click();
  await page.getByTestId('bulk-configure-btn').click();
  await expect(page.getByTestId('bulk-field-modal')).toBeVisible();
  await page.getByTestId(fieldTestId).click();
  // "Done" is enabled only once ≥1 field is ticked (anonymize-always semantics).
  await expect(page.getByTestId('bulk-field-done')).toBeEnabled();
  await page.getByTestId('bulk-field-done').click();
  await expect(page.getByTestId('bulk-field-modal')).toHaveCount(0);
  return true;
}

test.describe('Anonymizer · bulk (multi-table)', () => {
  test('renders a tab per entity type', async ({ page }) => {
    await page.goto('/admin/anonymizer/bulk');
    await expect(page.getByTestId('bulk-tab-beneficiary')).toBeVisible({ timeout: 15_000 });
    await expect(page.getByTestId('bulk-tab-user')).toBeVisible();
    await expect(page.getByTestId('bulk-tab-office')).toBeVisible();
    await expect(page.getByTestId('select-all-checkbox')).toBeVisible();
  });

  test('each table tab loads its own candidates (beneficiary/user/office GET)', async ({ page }) => {
    await page.goto('/admin/anonymizer/bulk');
    for (const type of ['beneficiary', 'user', 'office'] as const) {
      await page.getByTestId(`bulk-tab-${type}`).click();
      await expect(page.getByTestId('select-all-checkbox')).toBeVisible({ timeout: 15_000 });
      // The candidate list resolves from the live per-type endpoint; rows render
      // when the seed has data for that table.
      await page
        .locator('[data-testid^="row-checkbox-"]')
        .first()
        .waitFor({ state: 'visible', timeout: 10_000 })
        .catch(() => {});
    }
  });

  test('configure two tables → run bar lists both → run gated for non-super_admin', async ({ page }) => {
    await page.goto('/admin/anonymizer/bulk');
    await expect(page.getByTestId('bulk-tab-beneficiary')).toBeVisible({ timeout: 15_000 });

    // Table 1 — beneficiary (active by default).
    const okBene = await configureActiveTable(page, 'bulk-field-firstName');
    test.skip(!okBene, 'no seeded beneficiaries');

    // Table 2 — user.
    await page.getByTestId('bulk-tab-user').click();
    const okUser = await configureActiveTable(page, 'bulk-field-firstName');
    test.skip(!okUser, 'no seeded users');

    // The run bar aggregates every configured table (one summary chip each).
    const toolbar = page.getByTestId('bulk-toolbar');
    await expect(toolbar).toBeVisible();
    await expect(toolbar.locator('.bulk-toolbar__count')).toHaveCount(2);

    // The default storageState is a plain `admin`; execute is super_admin-only, so
    // the run is gated client-side: read-only notice + disabled run button.
    await expect(page.getByTestId('bulk-readonly-notice')).toBeVisible();
    await expect(page.getByTestId('bulk-anonymize-btn')).toBeDisabled();
  });

  test('@worker CF-bulk · configured tables redact through the worker', async ({ page }) => {
    // Execute is super_admin-only AND needs the BullMQ worker + Redis. Opt-in via
    // E2E_ANONYMIZER_WORKER=1; also self-skips unless the session is super_admin
    // (the run button is disabled and the read-only notice shows otherwise).
    test.skip(process.env.E2E_ANONYMIZER_WORKER !== '1', 'requires super_admin + worker (opt-in)');
    await page.goto('/admin/anonymizer/bulk');
    test.skip(await page.getByTestId('bulk-readonly-notice').isVisible(), 'session is not super_admin');
    const ok = await configureActiveTable(page, 'bulk-field-firstName');
    test.skip(!ok, 'no seeded beneficiaries');
    await page.getByTestId('bulk-anonymize-btn').click();
    await page.locator('.p-confirm-dialog .p-confirm-dialog-accept').click();
    await expect(page.getByTestId('grace-banner')).toBeVisible();
    await expect(page.getByTestId('bulk-progress')).toBeVisible({ timeout: 8_000 });
  });
});
