import { expect, test } from '@playwright/test';

// TEST-002 @pwa — when a new service worker is installed and waiting, the app
// surfaces the UpdateToast ("A new version is available." + "Update now"). If
// the outbox has unsynced ops, "Update now" first shows a blocking
// confirmation so the user does not reload mid-sync.
test('@pwa update toast appears when a new SW is waiting and applies the update @flaky', async ({ page }) => {
  await page.goto('/');

  // Ensure the SW has registered and activated before forcing an update.
  await page.evaluate(async () => {
    if ('serviceWorker' in navigator) await navigator.serviceWorker.ready;
  });

  // Force the registration to fetch a fresh worker. In a real CI run the build
  // step produces a new SW hash; here we trigger the update check so the
  // `waiting` event the UpdateToast listens for can fire.
  await page.evaluate(async () => {
    const reg = await navigator.serviceWorker.getRegistration();
    await reg?.update();
  });

  const toast = page.getByText('A new version is available.');
  await expect(toast).toBeVisible({ timeout: 30_000 });

  await page.getByRole('button', { name: 'Update now' }).click();

  // Applying the update messages skipWaiting; the `controlling` listener reloads
  // the page, after which the toast is gone.
  await page.waitForLoadState('load');
  await expect(page.getByText('A new version is available.')).toHaveCount(0);
});

test('@pwa update with unsynced ops shows the blocking confirmation @flaky', async ({ page }) => {
  await page.goto('/');
  await page.evaluate(async () => {
    if ('serviceWorker' in navigator) await navigator.serviceWorker.ready;
  });

  // Queue an unsynced op so pendingCount > 0 (a beneficiary created offline).
  await page.context().setOffline(true);
  await page.goto('/beneficiaries/new');
  await page.getByLabel(/first.?name|nombre/i).first().fill('Update');
  await page.getByLabel(/last.?name|apellido/i).first().fill('Blocked');
  await page.getByRole('button', { name: /submit|save|guardar|create/i }).click();
  await expect(page.getByRole('status')).toContainText(/pending change/i);

  await page.evaluate(async () => {
    const reg = await navigator.serviceWorker.getRegistration();
    await reg?.update();
  });

  await page.getByRole('button', { name: 'Update now' }).click();

  // Blocking alertdialog warns about unsynced changes instead of reloading.
  await expect(page.getByRole('alertdialog')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Update anyway' })).toBeVisible();
});
