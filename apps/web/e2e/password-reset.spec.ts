import { test, expect, type Page } from '@playwright/test';

// No auth needed — anyone can request a password reset. Runs against the REAL
// backend (no stubs), complementing the stubbed coverage in auth-modules.spec.ts.
test.use({ storageState: { cookies: [], origins: [] } });

// The forgot-password form (redesigned) only submits once hydrated — the shared
// SubmitButton flips from type="button" to "submit" on mount. Wait for that
// before filling/clicking so the request isn't lost to a native GET submit.
async function gotoForgotReady(page: Page) {
  await page.goto('/forgot-password');
  await expect(page.getByRole('button', { name: 'Send reset link' })).toHaveAttribute('type', 'submit');
}

test('password reset request always shows confirmation (anti-enumeration)', async ({ page }) => {
  await gotoForgotReady(page);
  await expect(page.getByLabel('Email', { exact: true })).toBeVisible();

  await page.getByLabel('Email', { exact: true }).fill('admin@ga10.local');
  await page.getByRole('button', { name: 'Send reset link' }).click();

  // The server always shows the same confirmation regardless of whether the
  // email exists (anti-enumeration).
  await expect(page.getByRole('heading', { name: 'Check your inbox' })).toBeVisible({ timeout: 10_000 });
});

test('password reset shows confirmation even for unknown email', async ({ page }) => {
  await gotoForgotReady(page);
  await page.getByLabel('Email', { exact: true }).fill('nobody@example.invalid');
  await page.getByRole('button', { name: 'Send reset link' }).click();
  await expect(page.getByRole('heading', { name: 'Check your inbox' })).toBeVisible({ timeout: 10_000 });
});
