import { expect, test } from '@playwright/test';
import { collectConsoleErrors, goOffline, goOnline } from './helpers/offline';

// TEST-001 @offline — edit then delete an existing beneficiary while offline;
// both mutations queue and flush in order on reconnect.
test('@offline edit and delete offline, flush in order on reconnect @flaky', async ({ page, context, request }) => {
  const collector = collectConsoleErrors(page);

  // Seed a beneficiary online so we have a row to mutate.
  const created = await request.post('/api/beneficiaries', {
    data: {
      firstName: 'Edit',
      lastName: 'Target',
      email: `e2e-edit-${Date.now()}@playwright.test`,
    },
  });
  expect(created.ok()).toBeTruthy();
  const { id } = (await created.json()) as { id: string };

  await page.goto(`/beneficiaries/${id}/edit`);
  await goOffline(context);

  // Edit
  await page.getByLabel(/first.?name|nombre/i).first().fill('Edited');
  await page.getByRole('button', { name: /submit|save|guardar|update/i }).click();
  const banner = page.getByRole('status');
  await expect(banner).toBeVisible();
  await expect(banner).toContainText(/pending change/i);

  // Delete
  await page.goto(`/beneficiaries/${id}`);
  await page.getByRole('button', { name: /delete|remove|eliminar/i }).first().click();
  await page.getByRole('button', { name: /confirm|delete|yes|sí/i }).first().click();
  await expect(banner).toContainText(/2 pending changes/i);

  await goOnline(context);
  await expect
    .poll(async () => (await banner.count()) === 0 || !(await banner.textContent())?.match(/pending change/i), {
      timeout: 30_000,
    })
    .toBeTruthy();

  // After flush the row is gone server-side.
  const fetched = await request.get(`/api/beneficiaries/${id}`);
  expect(fetched.status()).toBe(404);

  expect(collector.errors, `console errors:\n${collector.errors.join('\n')}`).toHaveLength(0);
});
