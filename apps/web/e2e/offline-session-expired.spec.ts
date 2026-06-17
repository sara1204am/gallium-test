import { expect, test } from '@playwright/test';
import { goOffline, goOnline } from './helpers/offline';

// TEST-001 @offline — when BOTH access and refresh tokens are gone, reconnecting
// must surface the "Session expired" connectivity state (not silently drop the
// queued op), prompting the user to re-authenticate while preserving the outbox.
test('@offline fully expired session surfaces a session_expired banner @flaky', async ({ page, context }) => {
  await page.goto('/beneficiaries/new');
  await page.getByLabel(/first.?name|nombre/i).first().fill('Session');
  await page.getByLabel(/last.?name|apellido/i).first().fill('Expired');

  // Kill the entire session: no access token, no refresh token.
  await context.clearCookies();

  await goOffline(context);
  await page.getByRole('button', { name: /submit|save|guardar|create/i }).click();
  const banner = page.getByRole('status');
  await expect(banner).toContainText(/pending change/i);

  await goOnline(context);

  // The connectivity store transitions to session_expired; the banner shows the
  // re-auth prompt and the pending op is retained (not discarded).
  await expect(banner).toContainText(/session expired/i, { timeout: 30_000 });
  await expect(banner).toContainText(/pending change/i);
});
