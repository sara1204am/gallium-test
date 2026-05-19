import { test as setup } from '@playwright/test';
import * as path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const authFile = path.join(__dirname, '.auth/admin.json');

setup('admin login', async ({ page }) => {
  await page.goto('/login');
  await page.getByLabel('Email').fill(process.env.E2E_EMAIL ?? 'admin@ga10.local');
  await page.getByLabel('Password').fill(process.env.E2E_PASSWORD ?? 'Admin123!Admin');
  // exact: true — the page also has a "Sign in with a passkey" button that
  // matches the substring without the flag.
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  // Wait until we leave /login — may land on /welcome or / depending on seed state.
  await page.waitForURL((url) => !url.pathname.startsWith('/login'), { timeout: 10_000 });
  await page.context().storageState({ path: authFile });
});
