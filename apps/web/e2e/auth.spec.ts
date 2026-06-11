import { test, expect } from '@playwright/test';

// These tests exercise the login page itself — clear the project-level auth state.
test.use({ storageState: { cookies: [], origins: [] } });

test('unauthenticated request to /dms redirects to /login', async ({ page }) => {
  await page.goto('/dms');
  await page.waitForURL('**/login**');
  await expect(page).toHaveURL(/\/login/);
});

test('wrong password shows error alert', async ({ page }) => {
  await page.goto('/login');
  const submit = page.getByRole('button', { name: 'Sign in', exact: true });
  // The shared SubmitButton stays type="button" until the form hydrates; wait
  // for it to flip so the click submits via React instead of a native GET.
  await expect(submit).toHaveAttribute('type', 'submit');
  await page.getByLabel('Email', { exact: true }).fill('admin@ga10.local');
  await page.getByLabel('Password', { exact: true }).fill('definitely-wrong-password');
  await submit.click();
  // The failure surfaces as both a toast and an inline banner (both
  // role="alert"); anchor on the exact banner copy to disambiguate.
  await expect(
    page.getByRole('alert').filter({ hasText: /^Wrong email or password\.$/ }),
  ).toBeVisible();
});

test('correct credentials redirect away from /login', async ({ page }) => {
  await page.goto('/login');
  const submit = page.getByRole('button', { name: 'Sign in', exact: true });
  await expect(submit).toHaveAttribute('type', 'submit');
  await page.getByLabel('Email', { exact: true }).fill(process.env.E2E_EMAIL ?? 'admin@ga10.local');
  await page.getByLabel('Password', { exact: true }).fill(process.env.E2E_PASSWORD ?? 'Admin123!Admin');
  await submit.click();
  await page.waitForURL((url) => !url.pathname.startsWith('/login'), { timeout: 10_000 });
  await expect(page).not.toHaveURL(/\/login/);
});
