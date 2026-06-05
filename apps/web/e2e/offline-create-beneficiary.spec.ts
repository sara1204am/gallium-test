import { expect, test } from '@playwright/test';
import { collectConsoleErrors, goOffline, goOnline } from './helpers/offline';

// TEST-001 @offline — create a beneficiary while offline, confirm it is queued
// in the outbox, and that it flushes once connectivity returns.
test('@offline create beneficiary offline, sync on reconnect', async ({ page, context }) => {
  const collector = collectConsoleErrors(page);

  await page.goto('/beneficiaries/new');
  await page.getByLabel(/first.?name|nombre/i).first().fill('Offline');
  await page.getByLabel(/last.?name|apellido/i).first().fill('Created');

  await goOffline(context);
  await page.getByRole('button', { name: /submit|save|guardar|create/i }).click();

  // The connectivity banner is an aria-live role="status" strip; while offline
  // with a queued op it surfaces the offline title + a pending-count chip.
  const banner = page.getByRole('status');
  await expect(banner).toBeVisible();
  await expect(banner).toContainText(/pending change/i);

  await goOnline(context);
  // Once flushed the outbox is empty: the banner either disappears or shows no
  // remaining pending changes.
  await expect
    .poll(async () => (await banner.count()) === 0 || !(await banner.textContent())?.match(/pending change/i), {
      timeout: 30_000,
    })
    .toBeTruthy();

  expect(collector.errors, `console errors:\n${collector.errors.join('\n')}`).toHaveLength(0);
});
