import { expect, test } from '@playwright/test';
import { collectConsoleErrors, goOffline, goOnline } from './helpers/offline';

// TEST-001 @offline — submit a Ga10Forms form response while offline; the
// response is persisted to the outbox and replayed on reconnect.
test('@offline submit a form response offline, replay on reconnect @flaky', async ({ page, context }) => {
  const collector = collectConsoleErrors(page);

  // Open the first available form runtime. The list page links to runnable forms.
  await page.goto('/forms');
  const firstForm = page.getByRole('link', { name: /fill|respond|open|run/i }).first();
  await firstForm.click();
  await page.waitForLoadState('networkidle').catch(() => {});

  await goOffline(context);

  // Fill the first text input the engine renders and submit.
  const firstInput = page.locator('input[type="text"], textarea').first();
  if (await firstInput.isVisible()) {
    await firstInput.fill('Offline form answer');
  }
  await page.getByRole('button', { name: /submit|send|finish|guardar/i }).first().click();

  const banner = page.getByRole('status');
  await expect(banner).toBeVisible();
  await expect(banner).toContainText(/pending change/i);

  await goOnline(context);
  await expect
    .poll(async () => (await banner.count()) === 0 || !(await banner.textContent())?.match(/pending change/i), {
      timeout: 30_000,
    })
    .toBeTruthy();

  expect(collector.errors, `console errors:\n${collector.errors.join('\n')}`).toHaveLength(0);
});
