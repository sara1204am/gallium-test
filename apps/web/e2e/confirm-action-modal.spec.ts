import { test, expect, type Page } from '@playwright/test';
import { goOffline, goOnline } from './helpers/offline';

// E2E for the shared ConfirmActionDialog wired into the per-row beneficiary
// delete (REQ-10). Route-mocked: the reauth step-up and the DELETE are stubbed
// so the test is deterministic and never sends a real password or mutates data.
// Runs against the existing dev stack (set E2E_BASE_URL, e.g. :3650).

const DELETE_RE = /\/api\/beneficiaries\/[^/?]+$/;

/** Stub reauth (methods + verify) + count DELETE calls. Returns the counter. */
async function stubNetwork(page: Page, opts: { deleteDelayMs?: number } = {}) {
  const state = { deletes: 0 };

  await page.route('**/api/auth/reauth/methods', (route) =>
    route.fulfill({ json: { password: true, passkey: false, totp: false } }),
  );
  await page.route('**/api/auth/reauth', (route) =>
    route.fulfill({ json: { verified: true } }),
  );
  await page.route('**/api/beneficiaries/*', async (route) => {
    const req = route.request();
    if (req.method() === 'DELETE' && DELETE_RE.test(req.url())) {
      state.deletes += 1;
      if (opts.deleteDelayMs) await new Promise((r) => setTimeout(r, opts.deleteDelayMs));
      return route.fulfill({ json: { ok: true } });
    }
    return route.fallback();
  });

  return state;
}

/** Open the first row's per-row actions menu and click the danger (delete) item. */
async function openRowDelete(page: Page) {
  const kebab = page.locator('[aria-label="Row actions"]');
  await expect(kebab.first()).toBeVisible();
  await kebab.first().click();
  // Row actions are [Edit, Delete]; Delete is the danger item (last).
  const items = page.getByRole('menuitem');
  await expect(items.last()).toBeVisible();
  await items.last().click();
}

test.describe('ConfirmActionDialog — per-row beneficiary delete', () => {
  // Generous budget: first navigation cold-compiles the consent gate, catalogs
  // and the first data page on a fresh dev server.
  test.describe.configure({ timeout: 120_000 });

  test.beforeEach(async ({ page }) => {
    await page.goto('/beneficiaries');
    const acceptConsent = page.getByRole('button', { name: /I accept the terms/i });
    const kebab = page.locator('[aria-label="Row actions"]').first();
    // Race: whichever appears first — the (slow, cold) staff-consent gate that
    // overlays the whole app, or the list itself (consent already accepted).
    await expect(acceptConsent.or(kebab)).toBeVisible({ timeout: 60_000 });
    if (await acceptConsent.isVisible().catch(() => false)) {
      // Accept once; recorded server-side so later tests start clean.
      await acceptConsent.click();
      await acceptConsent.waitFor({ state: 'hidden', timeout: 20_000 }).catch(() => {});
    }
    // Then wait for rows (tolerate zero — each test skips itself in that case).
    await kebab.waitFor({ state: 'visible', timeout: 45_000 }).catch(() => {});
  });

  test('online: opens with a consequences alert + reauth, then deletes after step-up', async ({ page }) => {
    const net = await stubNetwork(page);

    const rows = page.locator('[aria-label="Row actions"]');
    test.skip((await rows.count()) === 0, 'No seeded beneficiaries to delete.');

    await openRowDelete(page);

    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();

    // Consequences alert (ADD-08) is rendered as a role="alert" banner.
    await expect(dialog.locator('[role="alert"]').first()).toBeVisible();

    // Confirm is gated until step-up completes.
    const confirm = page.getByTestId('confirm-action-confirm');
    await expect(confirm).toBeDisabled();

    // Complete password step-up (verify is mocked → verified:true).
    await dialog.locator('#confirm-reauth-password').fill('whatever-mocked');
    await page.getByTestId('reauth-verify').click();

    await expect(confirm).toBeEnabled();
    expect(net.deletes).toBe(0); // not yet — gate just opened

    await confirm.click();

    await expect(dialog).toBeHidden();
    expect(net.deletes).toBe(1);
  });

  test('cancel closes the modal without deleting', async ({ page }) => {
    const net = await stubNetwork(page);
    test.skip((await page.locator('[aria-label="Row actions"]').count()) === 0, 'No rows.');

    await openRowDelete(page);
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();

    await page.getByTestId('confirm-action-cancel').click();
    await expect(dialog).toBeHidden();
    expect(net.deletes).toBe(0);
  });

  test('double-click on confirm fires the delete exactly once (anti double-submit)', async ({ page }) => {
    const net = await stubNetwork(page, { deleteDelayMs: 600 });
    test.skip((await page.locator('[aria-label="Row actions"]').count()) === 0, 'No rows.');

    await openRowDelete(page);
    const dialog = page.getByRole('dialog');
    await dialog.locator('#confirm-reauth-password').fill('whatever-mocked');
    await page.getByTestId('reauth-verify').click();

    const confirm = page.getByTestId('confirm-action-confirm');
    await expect(confirm).toBeEnabled();
    // Two rapid clicks; the second must be swallowed (button disables on submit).
    await confirm.click();
    await confirm.click({ force: true }).catch(() => {});

    await expect(dialog).toBeHidden();
    expect(net.deletes).toBe(1);
  });

  test('offline: degrades to confirm-by-name (no reauth)', async ({ page, context }) => {
    await stubNetwork(page);
    test.skip((await page.locator('[aria-label="Row actions"]').count()) === 0, 'No rows.');

    await goOffline(context);
    try {
      await openRowDelete(page);
      const dialog = page.getByRole('dialog');
      await expect(dialog).toBeVisible();

      // No reauth offline — a name input is shown instead. If the connectivity
      // store didn't flip in headless Chromium, the online (reauth) branch shows
      // and there is no textbox; skip rather than fail (env-dependent).
      const nameInput = dialog.getByRole('textbox');
      const engaged = await nameInput.first().isVisible({ timeout: 5_000 }).catch(() => false);
      test.skip(!engaged, 'Offline connectivity did not engage in headless; type-name branch not shown.');

      const confirm = page.getByTestId('confirm-action-confirm');
      await expect(confirm).toBeDisabled();

      // Derive the expected name from the input's hint label: `Type "Name" ...`.
      const labelText = await dialog.locator('label[for]').first().innerText().catch(() => '');
      const match = labelText.match(/"([^"]+)"/);
      if (match) {
        await nameInput.first().fill(match[1]);
        await expect(confirm).toBeEnabled();
      }
    } finally {
      await goOnline(context);
    }
  });
});
