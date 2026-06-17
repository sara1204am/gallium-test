import { expect, test } from '@playwright/test';
import { collectConsoleErrors, goOffline, goOnline } from './helpers/offline';

// TEST-003 @stress — rapidly toggle connectivity while ops are queued. The
// engine must converge to a drained outbox (no stuck/duplicated ops) and the
// banner must settle to its healthy state, with no console errors throughout.
test('@stress connectivity flapping converges to a drained, error-free state @flaky', async ({ page, context }) => {
  test.setTimeout(120_000);
  const collector = collectConsoleErrors(page);

  await page.goto('/beneficiaries/new');
  await page.getByLabel(/first.?name|nombre/i).first().fill('Flap');
  await page.getByLabel(/last.?name|apellido/i).first().fill('Test');

  await goOffline(context);
  await page.getByRole('button', { name: /submit|save|guardar|create/i }).click();
  const banner = page.getByRole('status');
  await expect(banner).toContainText(/pending change/i);

  // Flap connectivity 10 times in quick succession.
  for (let i = 0; i < 10; i++) {
    await goOnline(context);
    await page.waitForTimeout(250);
    await goOffline(context);
    await page.waitForTimeout(250);
  }
  await goOnline(context);

  // Eventually drains to a healthy banner (gone or no pending changes).
  await expect
    .poll(async () => (await banner.count()) === 0 || !(await banner.textContent())?.match(/pending change/i), {
      timeout: 60_000,
    })
    .toBeTruthy();

  expect(collector.errors, `console errors:\n${collector.errors.join('\n')}`).toHaveLength(0);
});
