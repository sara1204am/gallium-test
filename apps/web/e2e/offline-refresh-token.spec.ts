import { expect, test } from '@playwright/test';
import { collectConsoleErrors, goOffline, goOnline } from './helpers/offline';

// TEST-001 @offline — an access token that expires while offline is silently
// refreshed (refresh_token rotation) on reconnect, so the queued op flushes
// without bouncing the user to /login.
test('@offline expired access token is refreshed transparently on reconnect @flaky', async ({ page, context }) => {
  const collector = collectConsoleErrors(page);

  await page.goto('/beneficiaries/new');
  await page.getByLabel(/first.?name|nombre/i).first().fill('Refresh');
  await page.getByLabel(/last.?name|apellido/i).first().fill('Token');

  // Expire only the short-lived access token; the rotating refresh token stays.
  await context.clearCookies({ name: 'access_token' });

  await goOffline(context);
  await page.getByRole('button', { name: /submit|save|guardar|create/i }).click();
  const banner = page.getByRole('status');
  await expect(banner).toContainText(/pending change/i);

  await goOnline(context);

  // The op flushes after a transparent refresh — we must NOT be redirected to
  // the login screen.
  await expect
    .poll(async () => (await banner.count()) === 0 || !(await banner.textContent())?.match(/pending change/i), {
      timeout: 30_000,
    })
    .toBeTruthy();
  expect(page.url()).not.toContain('/login');

  expect(collector.errors, `console errors:\n${collector.errors.join('\n')}`).toHaveLength(0);
});
