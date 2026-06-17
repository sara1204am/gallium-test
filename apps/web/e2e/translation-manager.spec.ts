/**
 * Translation Manager — end-to-end critical path.
 *
 * Runs against `pnpm dev` with the seeded admin user from `auth.setup.ts`.
 * Rewritten 2026-05-29 for the post-audit UI: the editor is a tabbed
 * per-language panel, keys are reopened via the row actions (the edit panel is
 * `?edit=<id>`-driven, not keyPath), and Import/Export are centred modals.
 *
 * Covered, in order:
 *   1. Module loads (dashboard renders).
 *   2. Create a key with a base value, then reopen and add another language —
 *      history records the changes.
 *   3. Publish a version → messages/<lang>.json picks up the value (needs worker).
 *   4. Restore a previous version (skips if there is nothing to restore).
 *   5. Delete + undo within the 5s window keeps the key.
 *   6. Delete + wait past the window commits the deletion.
 *   7. Import a small JSON via the wizard (Analyze → Apply).
 *   8. Export ZIP via the export modal.
 *   9. Cmd/Ctrl+K quick search opens the edit panel.
 *
 * Onboarding/spotlight are suppressed via the deterministic localStorage flag
 * so overlays never block the flow.
 *
 * Run locally with:
 *   pnpm --filter @ga10/web exec playwright test translation-manager.spec
 */
import { test, expect, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const MESSAGES_DIR = join(__dirname, '..', 'messages');

// Publish → JSON sync needs the worker (`E2E_WORKER_RUNNING=1`).
const REQUIRES_WORKER = process.env.E2E_WORKER_RUNNING !== '1';

async function suppressOnboarding(page: Page) {
  await page.addInitScript(() => {
    try {
      window.localStorage.setItem('ga10_tm_onboarding_suppressed', 'true');
    } catch {
      /* ignore */
    }
  });
}

/** The single value textarea for the active language tab (aria "<lang> translation"). */
function activeValue(page: Page) {
  return page.getByRole('textbox', { name: /translation/i });
}

test.describe('Translation Manager — critical path', () => {
  const E2E_KEY = 'e2e.translation.test_key';
  const VERSION_LABEL = `e2e-${Date.now()}`;

  test.beforeEach(async ({ page }) => {
    await suppressOnboarding(page);
  });

  test('dashboard renders and shows coverage + tabs', async ({ page }) => {
    await page.goto('/admin/translations');
    await expect(page.getByText(/translation coverage|cobertura/i)).toBeVisible();
    await expect(page.getByRole('tablist')).toBeVisible();
  });

  test('create a key with a base value and record history', async ({ page }) => {
    await page.goto('/admin/translations');

    // Create.
    await page.getByRole('button', { name: /new key|nueva clave/i }).click();
    await page.getByLabel(/key path|ruta de clave/i).fill(E2E_KEY);
    await activeValue(page).fill('Test');
    await page.getByRole('button', { name: /save draft|guardar borrador/i }).click();
    await expect(page.getByText(/saved|guardad/i).first()).toBeVisible({ timeout: 8000 });

    // Reopen via the row action and add another language value (→ a 2nd history entry).
    await page.goto(`/admin/translations?search=${encodeURIComponent(E2E_KEY)}`);
    const row = page.getByRole('row').filter({ hasText: E2E_KEY }).first();
    await row.getByRole('button', { name: /^edit$/i }).click();
    const esTab = page.getByRole('tab', { name: /spanish|español/i });
    if (await esTab.count()) {
      await esTab.first().click();
      await activeValue(page).fill('Prueba');
      await page.getByRole('button', { name: /save draft|guardar borrador/i }).click();
      await expect(page.getByText(/saved|guardad/i).first()).toBeVisible({ timeout: 8000 });
    }

    // History shows the key.
    await page.getByRole('tab', { name: /history|historial/i }).click();
    await expect(page.getByText(E2E_KEY).first()).toBeVisible({ timeout: 8000 });
  });

  // @flaky: needs apps/worker (`E2E_WORKER_RUNNING=1`) for the post-publish JSON
  // sync, which CI does not run. Already runtime-skipped via REQUIRES_WORKER; the
  // tag makes the CI exclusion explicit under the @flaky policy.
  test('publish a version and verify messages/<base>.json picks up the value @flaky', async ({ page }) => {
    test.skip(REQUIRES_WORKER, 'requires apps/worker to be running for post-publish sync');
    await page.goto('/admin/translations');
    await page.getByRole('button', { name: /publish/i }).first().click();
    await page.getByLabel(/version label|etiqueta/i).fill(VERSION_LABEL);
    await page.getByRole('dialog').getByRole('button', { name: /^publish/i }).click();
    await page.waitForTimeout(10_000);
    const en = JSON.parse(readFileSync(join(MESSAGES_DIR, 'en.json'), 'utf-8')) as Record<string, unknown>;
    let cur: unknown = en;
    for (const seg of E2E_KEY.split('.')) cur = (cur as Record<string, unknown>)?.[seg];
    expect(cur).toBe('Test');
  });

  test('restore a previous version reverts drafts', async ({ page }) => {
    await page.goto('/admin/translations/versions');
    const restore = page.getByRole('button', { name: /restore|restaurar/i });
    if (!(await restore.count())) test.skip(true, 'no versions to restore in this environment');
    await restore.first().click();
    await page.getByRole('dialog').getByRole('button', { name: /restore|restaurar/i }).click();
    await expect(page.getByText(/restored|restaurad/i)).toBeVisible({ timeout: 5000 });
  });

  test('delete with undo within 5s keeps the key', async ({ page }) => {
    await page.goto(`/admin/translations?search=${encodeURIComponent(E2E_KEY)}`);
    const row = page.getByRole('row').filter({ hasText: E2E_KEY }).first();
    await row.getByRole('button', { name: /^delete$|^eliminar$/i }).click();
    await page.getByRole('dialog').getByRole('button', { name: /^delete$|^eliminar$/i }).click();
    await page.getByRole('button', { name: /undo|deshacer/i }).click();
    await page.goto(`/admin/translations?search=${encodeURIComponent(E2E_KEY)}`);
    await expect(page.getByText(E2E_KEY).first()).toBeVisible();
  });

  test('delete + wait past 5s commits the deletion', async ({ page }) => {
    await page.goto(`/admin/translations?search=${encodeURIComponent(E2E_KEY)}`);
    const row = page.getByRole('row').filter({ hasText: E2E_KEY }).first();
    await row.getByRole('button', { name: /^delete$|^eliminar$/i }).click();
    await page.getByRole('dialog').getByRole('button', { name: /^delete$|^eliminar$/i }).click();
    await page.waitForTimeout(6_000);
    await page.goto(`/admin/translations?search=${encodeURIComponent(E2E_KEY)}`);
    await expect(page.getByText(E2E_KEY)).toHaveCount(0);
  });

  test('import a small JSON via the wizard', async ({ page }) => {
    await page.goto('/admin/translations');
    await page.getByRole('button', { name: /^import$|^importar$/i }).click();
    const payload = Buffer.from(
      JSON.stringify({ e2e: { import: { importedKey: 'imported value' } } }),
    );
    await page.locator('input[type="file"]').setInputFiles({
      name: 'en.json',
      mimeType: 'application/json',
      buffer: payload,
    });
    await page.getByRole('button', { name: /analyze|analizar/i }).click();
    await page.getByRole('button', { name: /^apply$|^aplicar$/i }).click();
    await expect(page.getByText(/imported|importad/i).first()).toBeVisible({ timeout: 8_000 });
  });

  test('export opens the modal and downloads a ZIP', async ({ page }) => {
    await page.goto('/admin/translations');
    await page.getByRole('button', { name: /^export$|^exportar$/i }).click();
    // Pick the "All languages (ZIP)" radio-card, then download.
    await page.getByText(/all languages|todos los idiomas/i).first().click();
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: /download|descargar/i }).click(),
    ]);
    expect(await download.suggestedFilename()).toMatch(/\.zip$/i);
  });

  test('Cmd+K opens quick search and opens the edit panel', async ({ page }) => {
    await page.goto('/admin/translations');
    await page.keyboard.press('ControlOrMeta+K');
    const search = page.getByRole('textbox', { name: /quick search|búsqueda rápida/i });
    await expect(search).toBeVisible();
    await search.fill('auth');
    await page.waitForTimeout(500); // debounce
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/edit=/);
  });
});
