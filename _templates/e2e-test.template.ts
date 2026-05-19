// Template: Playwright E2E spec
// Save to: apps/web/e2e/{{kebab-name}}.spec.ts

import { test, expect } from './fixtures';

test.describe('{{Name}}', () => {
  test('list renders for authenticated user', async ({ page, auth }) => {
    await auth.loginAs('admin');
    await page.goto('/{{kebab-name}}');
    await expect(page.getByRole('heading', { name: /{{Name}}/i })).toBeVisible();
  });

  test('create flow', async ({ page, auth }) => {
    await auth.loginAs('admin');
    await page.goto('/{{kebab-name}}/new');
    await page.getByLabel(/name/i).fill('Test {{Name}}');
    await page.getByRole('button', { name: /save/i }).click();
    await expect(page).toHaveURL(/\/{{kebab-name}}\/[a-z0-9-]+$/i);
  });
});
