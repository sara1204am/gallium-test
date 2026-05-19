import { test, expect } from '@playwright/test';

// Requires mailpit running (docker compose up -d) so the mailer can send without error.

test('send an invitation shows the confirmation screen', async ({ page }) => {
  await page.goto('/admin/users/invite');
  await expect(page.getByRole('heading', { name: 'Invite user' })).toBeVisible();

  // Use a timestamped address to avoid duplicate-email conflicts across runs.
  const email = `e2e+invite+${Date.now()}@example.com`;
  await page.getByLabel('Email address').fill(email);
  await page.getByRole('button', { name: 'Send invitation' }).click();

  await expect(page.getByRole('heading', { name: 'Invitation sent' })).toBeVisible({ timeout: 10_000 });
  await expect(page.getByText('invitation email has been sent')).toBeVisible();
  await expect(page.getByText(email)).toBeVisible();
});

test('invite page is reachable and shows the form', async ({ page }) => {
  await page.goto('/admin/users/invite');
  await expect(page.getByLabel('Email address')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Send invitation' })).toBeVisible();
});
