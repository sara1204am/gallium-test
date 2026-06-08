import { expect, test } from '@playwright/test';

// TEST-003 @stress — when OPFS/quota is (near) exhausted, staging a large file
// offline must surface the storage warning + "Free up space" CTA instead of
// silently failing. We stub `navigator.storage.estimate` to report a tiny quota
// before the app boots so the storage guard trips.
test('@stress quota exhaustion surfaces the storage warning + CTA', async ({ page, context }) => {
  await context.addInitScript(() => {
    const storage = (navigator as unknown as { storage: StorageManager }).storage;
    // Report almost-full storage: 5 MiB quota, fully used.
    storage.estimate = () =>
      Promise.resolve({ usage: 5 * 1024 * 1024, quota: 5 * 1024 * 1024 } as StorageEstimate);
  });

  await page.goto('/library');
  await page.getByRole('button', { name: /add resource|upload|new file/i }).first().click();

  // A 20 MiB file cannot fit the stubbed quota.
  const big = Buffer.alloc(20 * 1024 * 1024, 1);
  await page.setInputFiles('input[type=file]', {
    name: 'too-big.bin',
    mimeType: 'application/octet-stream',
    buffer: big,
  });

  // Real storage strings (offline.storage.* — blockMessage / freeUpCta).
  await expect(
    page.getByText(/Offline storage is (full|running low)/i),
  ).toBeVisible({ timeout: 15_000 });
  await expect(page.getByRole('button', { name: 'Free up space' })).toBeVisible();
});
