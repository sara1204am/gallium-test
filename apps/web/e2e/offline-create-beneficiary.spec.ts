import { expect, test } from '@playwright/test';
import { collectConsoleErrors, goOffline, goOnline } from './helpers/offline';

// TEST-001 @offline — create a beneficiary while offline, confirm it is queued
// in the outbox, and that it flushes once connectivity returns.
test('@offline create beneficiary offline, sync on reconnect @flaky', async ({ page, context }) => {
  const collector = collectConsoleErrors(page);

  await page.goto('/beneficiaries/new');
  // Fill ALL required fields — the BeneficiaryForm's Zod schema requires a valid
  // email, a username (≥3, [a-z0-9._-]), and a password (≥12 chars, 1 number,
  // 1 symbol). A partial form never submits, so nothing would be queued.
  const stamp = Date.now();
  await page.getByLabel(/first.?name|nombre/i).first().fill('Offline');
  await page.getByLabel(/last.?name|apellido/i).first().fill('Created');
  await page.getByLabel(/email/i).first().fill(`offline.${stamp}@example.com`);
  await page.getByLabel(/username/i).first().fill(`offline.${stamp}`);
  await page.getByLabel(/password/i).first().fill('Offline123!secure');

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
