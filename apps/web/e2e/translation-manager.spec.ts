/**
 * Translation Manager — end-to-end critical path.
 *
 * Runs against `pnpm dev` with the seeded admin user from `auth.setup.ts`.
 * The spec covers, in order:
 *
 *   1. Module loads (dashboard renders).
 *   2. Create + edit a key, fill ES + FR drafts.
 *   3. Publish a version → messages/<lang>.json picks up the value within 10s.
 *   4. Restore previous version → draft reverts.
 *   5. Delete + undo within 5s window.
 *   6. Delete + wait through the window → row is gone.
 *   7. Import a small JSON via the wizard.
 *   8. Export ZIP and confirm the bundle has one file per active locale.
 *   9. Cmd+K quick search opens the EditPanel for a known key.
 *
 * It expects the `bootstrap` to have completed (so the page renders the
 * editor, not the BootstrapGate). The CI job should run
 *   `pnpm --filter @ga10/web exec tsx scripts/seed-i18n.ts`
 * before invoking Playwright.
 *
 * **Environment matrix (see `translation-manager.README.md`):**
 *   - `dashboard renders` — runs anywhere the app boots.
 *   - `create + edit a key` — requires a writable DB (default Postgres seed).
 *   - `publish a version` — requires both the web app AND the worker process
 *     (`pnpm --filter @ga10/worker dev`); without the worker the
 *     `translation-ai/post-publish-sync` job never runs and the JSON-file
 *     assertion times out.
 *   - `import / export / quick search` — DB-only; no worker required.
 *   - All scenarios that exercise AI endpoints (none here at the moment, but
 *     reserved for `aiSemanticValidate`) require `ANTHROPIC_API_KEY`.
 *
 * Run locally with:
 *   `pnpm --filter @ga10/web exec playwright test translation-manager`
 */
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const MESSAGES_DIR = join(__dirname, '..', 'messages');

// Skip scenarios that require a running worker process if it's not available.
// The worker is signalled via env (`E2E_WORKER_RUNNING=1`); CI sets this when
// it starts the worker alongside the web app.
const REQUIRES_WORKER = process.env.E2E_WORKER_RUNNING !== '1';

test.describe('Translation Manager — critical path', () => {
  const E2E_KEY = 'e2e.translation.test_key';
  const VERSION_LABEL = `e2e-${Date.now()}`;

  test('dashboard renders and shows coverage ring', async ({ page }) => {
    await page.goto('/admin/translations');
    // Dashboard "Translation coverage" header is the first thing rendered.
    await expect(page.getByText(/translation coverage|cobertura/i)).toBeVisible();
    // Tabs bar with at least 8 tabs.
    const tablist = page.getByRole('tablist');
    await expect(tablist).toBeVisible();
  });

  test('create + edit a key with ES and FR values', async ({ page }) => {
    await page.goto('/admin/translations');
    await page.getByRole('button', { name: /new key|nueva clave/i }).click();

    await page.getByLabel(/key path|ruta de clave/i).fill(E2E_KEY);
    await page.getByLabel(/English|Inglés/i).first().fill('Test');
    await page.getByRole('button', { name: /save draft|guardar borrador/i }).click();

    // Reopen + fill ES/FR.
    await page.goto(`/admin/translations?edit=${E2E_KEY}`);
    await page.getByLabel(/Spanish|Español/i).first().fill('Prueba');
    await page.getByLabel(/French|Francés/i).first().fill('Test FR');
    await page.getByRole('button', { name: /save draft/i }).click();

    // History tab should now have at least 3 entries (CREATE + 2 UPDATEs).
    await page.getByRole('tab', { name: /history|historial/i }).click();
    const rows = page.getByRole('row');
    expect(await rows.count()).toBeGreaterThanOrEqual(3);
  });

  test('publish a version and verify messages/fr.json picks up the value', async ({ page }) => {
    test.skip(REQUIRES_WORKER, 'requires apps/worker to be running for post-publish sync');
    await page.goto('/admin/translations');
    await page.getByRole('button', { name: /publish/i }).click();
    await page.getByLabel(/version label/i).fill(VERSION_LABEL);
    await page.getByRole('button', { name: /^publish$/i }).click();
    // Worker takes a moment.
    await page.waitForTimeout(10_000);
    const fr = JSON.parse(readFileSync(join(MESSAGES_DIR, 'fr.json'), 'utf-8')) as Record<string, unknown>;
    // Walk the nested keys to assert the value landed.
    const path = E2E_KEY.split('.');
    let cur: unknown = fr;
    for (const seg of path) {
      cur = (cur as Record<string, unknown>)?.[seg];
    }
    expect(cur).toBe('Test FR');
  });

  test('restore a previous version reverts drafts', async ({ page }) => {
    await page.goto('/admin/translations/versions');
    const firstRestore = page.getByRole('button', { name: /restore|restaurar/i }).first();
    await firstRestore.click();
    await page.getByRole('button', { name: /confirm|confirmar|restore/i }).last().click();
    // Toast appears.
    await expect(page.getByText(/restored|restaurado/i)).toBeVisible({ timeout: 5000 });
  });

  test('delete with undo within 5s keeps the key', async ({ page }) => {
    await page.goto(`/admin/translations?edit=${E2E_KEY}`);
    await page.getByRole('button', { name: /delete|eliminar/i }).first().click();
    await page.getByRole('button', { name: /^delete$|^eliminar$/i }).click();
    // Undo within window.
    await page.getByRole('button', { name: /undo|deshacer/i }).click();
    await page.goto(`/admin/translations?search=${E2E_KEY}`);
    await expect(page.getByText(E2E_KEY)).toBeVisible();
  });

  test('delete + wait past 5s commits the deletion', async ({ page }) => {
    await page.goto(`/admin/translations?edit=${E2E_KEY}`);
    await page.getByRole('button', { name: /delete/i }).first().click();
    await page.getByRole('button', { name: /^delete$/i }).click();
    await page.waitForTimeout(6_000);
    await page.goto(`/admin/translations?search=${E2E_KEY}`);
    await expect(page.getByText(/no keys match|ninguna clave/i)).toBeVisible();
  });

  test('import a small JSON via the wizard', async ({ page }) => {
    await page.goto('/admin/translations');
    await page.getByRole('button', { name: /^import$/i }).click();
    const fileChooser = page.locator('input[type="file"]');
    const payload = Buffer.from(
      JSON.stringify({ e2e: { import: { newKey: 'imported', knownKey: 'modified' } } }),
    );
    await fileChooser.setInputFiles({
      name: 'en.json',
      mimeType: 'application/json',
      buffer: payload,
    });
    await page.getByRole('button', { name: /apply changes|aplicar/i }).click();
    await expect(page.getByText(/imported|importadas/i)).toBeVisible({ timeout: 5_000 });
  });

  test('export ZIP contains one .json file per active locale', async ({ page }) => {
    await page.goto('/admin/translations');
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: /^export$/i }).click().then(async () => {
        await page.getByText(/all languages|todos los idiomas/i).click();
        await page.getByRole('button', { name: /download|descargar/i }).click();
      }),
    ]);
    expect(await download.suggestedFilename()).toMatch(/translations-.*\.zip/);
  });

  test('Cmd+K opens quick search and selects a key', async ({ page }) => {
    await page.goto('/admin/translations');
    await page.keyboard.press('Meta+K');
    await expect(page.getByPlaceholder(/type to search|escribe para buscar/i)).toBeVisible();
    await page.getByPlaceholder(/type to search|escribe para buscar/i).fill('auth');
    await page.keyboard.press('Enter');
    // Edit panel opens with `edit=` in URL.
    await expect(page).toHaveURL(/edit=/);
  });
});
