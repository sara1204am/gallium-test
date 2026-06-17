import { expect, test } from '@playwright/test';
import { goOffline, goOnline } from './helpers/offline';

// TEST-001 @offline — drive a 3-way conflict through the real conflict UI.
//
// Selectors track the live SyncConflictCard component (conflicts-client.tsx):
// each entity renders a <section aria-label="…">, each field offers
// "Keep this" / "Overwrite with mine" / "Merge…" buttons, and the merge flow
// exposes a textarea (aria-label `${field} Merge…`) plus an "Apply" button.
test('@offline resolve a 3-way conflict via merge @flaky', async ({ page, context, request }) => {
  // Seed: create a beneficiary via the API.
  const created = await request.post('/api/beneficiaries', {
    data: {
      firstName: 'Base',
      lastName: 'Conflict',
      email: `e2e-conflict-${Date.now()}@playwright.test`,
    },
  });
  expect(created.ok()).toBeTruthy();
  const { id } = (await created.json()) as { id: string };

  // Local edit while offline (the "proposed"/yours side of the 3-way diff).
  await page.goto(`/beneficiaries/${id}/edit`);
  await page.getByLabel(/first.?name|nombre/i).first().fill('Mine');
  await goOffline(context);
  await page.getByRole('button', { name: /submit|save|guardar|update/i }).click();
  await expect(page.getByRole('status')).toBeVisible();

  // Server-side change lands while we were offline (the "current"/server side).
  await goOnline(context);
  const patched = await request.patch(`/api/beneficiaries/${id}`, { data: { firstName: 'Theirs' } });
  expect(patched.ok()).toBeTruthy();

  // The queued op now collides → a conflict appears in the conflicts list.
  await page.goto('/sync/conflicts');
  const card = page.getByRole('region').first();
  await expect(card).toBeVisible({ timeout: 30_000 });

  // Merge: open the merge editor, write a merged value, apply.
  await card.getByRole('button', { name: 'Merge…' }).first().click();
  const mergeBox = card.getByRole('textbox', { name: /Merge…$/ }).first();
  await mergeBox.fill('Merged');
  await card.getByRole('button', { name: 'Apply' }).first().click();

  // Once resolved the card clears from the list.
  await expect(card).toHaveCount(0, { timeout: 15_000 });
});
