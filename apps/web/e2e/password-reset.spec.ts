import { test, expect } from '@playwright/test';

// No auth needed — anyone can request a password reset.
test.use({ storageState: { cookies: [], origins: [] } });

test('password reset request always shows confirmation (anti-enumeration)', async ({ page }) => {
  await page.goto('/forgot-password');
  await expect(page.getByLabel('Email address')).toBeVisible();

  await page.getByLabel('Email address').fill('admin@ga10.local');
  await page.getByRole('button', { name: 'Send reset link' }).click();

  // The server always shows the same confirmation regardless of whether the email exists.
  await expect(
    page.getByText("you'll receive a password reset link"),
  ).toBeVisible({ timeout: 10_000 });
});

test('password reset shows confirmation even for unknown email', async ({ page }) => {
  await page.goto('/forgot-password');
  await page.getByLabel('Email address').fill('nobody@example.invalid');
  await page.getByRole('button', { name: 'Send reset link' }).click();
  await expect(page.getByText("you'll receive a password reset link")).toBeVisible({ timeout: 10_000 });
});
