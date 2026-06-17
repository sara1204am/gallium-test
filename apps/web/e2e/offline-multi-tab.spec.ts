import { expect, test } from '@playwright/test';
import { collectConsoleErrors, goOffline, goOnline } from './helpers/offline';

// TEST-001 @offline — two tabs share one SharedWorker-backed sync engine. An op
// queued in tab A must be observed (and flushed exactly once) across both tabs.
test('@offline two tabs share one outbox via the SharedWorker @flaky', async ({ context }) => {
  const tabA = await context.newPage();
  const tabB = await context.newPage();
  const collectorA = collectConsoleErrors(tabA);
  const collectorB = collectConsoleErrors(tabB);

  await tabA.goto('/beneficiaries/new');
  await tabB.goto('/beneficiaries');

  await goOffline(context);

  await tabA.getByLabel(/first.?name|nombre/i).first().fill('MultiTab');
  await tabA.getByLabel(/last.?name|apellido/i).first().fill('Shared');
  await tabA.getByRole('button', { name: /submit|save|guardar|create/i }).click();

  // Both tabs see the shared pending count via the shared engine port.
  await expect(tabA.getByRole('status')).toContainText(/pending change/i);
  await expect(tabB.getByRole('status')).toContainText(/pending change/i, { timeout: 15_000 });

  await goOnline(context);

  for (const banner of [tabA.getByRole('status'), tabB.getByRole('status')]) {
    await expect
      .poll(async () => (await banner.count()) === 0 || !(await banner.textContent())?.match(/pending change/i), {
        timeout: 30_000,
      })
      .toBeTruthy();
  }

  expect(collectorA.errors, `tabA console errors:\n${collectorA.errors.join('\n')}`).toHaveLength(0);
  expect(collectorB.errors, `tabB console errors:\n${collectorB.errors.join('\n')}`).toHaveLength(0);
});
