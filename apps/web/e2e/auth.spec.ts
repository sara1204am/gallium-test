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
  await page.getByLabel('Email').fill('admin@ga10.local');
  await page.getByLabel('Password').fill('definitely-wrong-password');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  // Next.js injects its own role="alert" for route announcements; filter by
  // the actual error copy to disambiguate.
  await expect(
    page.getByRole('alert').filter({ hasText: 'Wrong email or password' }),
  ).toBeVisible();
});

test('correct credentials redirect away from /login', async ({ page }) => {
  await page.goto('/login');
  await page.getByLabel('Email').fill(process.env.E2E_EMAIL ?? 'admin@ga10.local');
  await page.getByLabel('Password').fill(process.env.E2E_PASSWORD ?? 'Admin123!Admin');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await page.waitForURL((url) => !url.pathname.startsWith('/login'), { timeout: 10_000 });
  await expect(page).not.toHaveURL(/\/login/);
});
