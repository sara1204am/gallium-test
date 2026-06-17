import { expect, test } from '@playwright/test';
import { goOffline, goOnline } from './helpers/offline';

// TEST-003 @stress — queue 500 ops offline, flap connectivity, and confirm the
// engine drains the entire backlog without crashing or dropping ops.
//
// Targets the /admin/loadtest harness (a [data-testid="pendingCount"] counter
// and an "Add op" button) used to drive the sync engine at volume.
test('@stress flush 500 ops on reconnect through connectivity flapping @flaky', async ({ page, context }) => {
  test.setTimeout(180_000);

  await page.goto('/admin/loadtest');
  await goOffline(context);

  const addOp = page.getByRole('button', { name: 'Add op' });
  for (let i = 0; i < 500; i++) {
    await addOp.click();
  }
  await expect(page.getByTestId('pendingCount')).toHaveText('500');

  // Flap connectivity to stress the engine's resume/backoff logic.
  for (let i = 0; i < 5; i++) {
    await goOnline(context);
    await page.waitForTimeout(500);
    await goOffline(context);
    await page.waitForTimeout(500);
  }
  await goOnline(context);

  await expect(page.getByTestId('pendingCount')).toHaveText('0', { timeout: 120_000 });
});
