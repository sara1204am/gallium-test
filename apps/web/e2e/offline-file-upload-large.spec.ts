import { expect, test } from '@playwright/test';
import { collectConsoleErrors, goOffline, goOnline } from './helpers/offline';

// TEST-001 @offline — stage a large file (OPFS-backed) while offline; the blob
// is held locally and the resumable upload starts once connectivity returns.
test('@offline stage a large file offline, upload on reconnect @flaky', async ({ page, context }) => {
  const collector = collectConsoleErrors(page);

  await page.goto('/library');
  await page.getByRole('button', { name: /add resource|upload|new file/i }).first().click();

  await goOffline(context);

  // 8 MiB payload — large enough to exercise OPFS staging without blowing the
  // default in-CI quota.
  const big = Buffer.alloc(8 * 1024 * 1024, 1);
  await page.setInputFiles('input[type=file]', {
    name: 'offline-large.bin',
    mimeType: 'application/octet-stream',
    buffer: big,
  });

  const banner = page.getByRole('status');
  await expect(banner).toBeVisible();

  await goOnline(context);
  // Upload resumes; the staged-offline indicator clears.
  await expect
    .poll(async () => (await banner.count()) === 0 || !(await banner.textContent())?.match(/pending change/i), {
      timeout: 60_000,
    })
    .toBeTruthy();

  expect(collector.errors, `console errors:\n${collector.errors.join('\n')}`).toHaveLength(0);
});
