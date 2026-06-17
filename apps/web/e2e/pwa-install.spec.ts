import { expect, test } from '@playwright/test';

// TEST-002 @pwa — the app advertises an installable PWA: a valid manifest and a
// service worker that reaches the "activated" state, and the in-app install CTA
// appears when the browser fires `beforeinstallprompt`.
test('@pwa exposes a valid manifest and an activated service worker @flaky', async ({ page }) => {
  await page.goto('/');

  // Manifest is linked and fetchable with the required identity fields.
  const manifestHref = await page.locator('link[rel="manifest"]').getAttribute('href');
  expect(manifestHref, 'a <link rel="manifest"> must be present').toBeTruthy();

  const manifestRes = await page.request.get(manifestHref as string);
  expect(manifestRes.ok()).toBeTruthy();
  const manifest = (await manifestRes.json()) as {
    name?: string;
    short_name?: string;
    start_url?: string;
    display?: string;
    icons?: Array<{ src: string; sizes: string }>;
  };
  expect(manifest.name).toBeTruthy();
  expect(manifest.start_url).toBeTruthy();
  expect(['standalone', 'fullscreen', 'minimal-ui']).toContain(manifest.display);
  expect((manifest.icons ?? []).some((i) => i.sizes?.includes('512'))).toBeTruthy();

  // Service worker registers and activates.
  const activated = await page.evaluate(async () => {
    if (!('serviceWorker' in navigator)) return false;
    const reg = await navigator.serviceWorker.ready;
    return Boolean(reg.active && reg.active.state === 'activated');
  });
  expect(activated, 'service worker should reach "activated"').toBeTruthy();
});

test('@pwa in-app install CTA appears after beforeinstallprompt @flaky', async ({ page }) => {
  await page.goto('/');

  // Synthesize the install-eligibility event the install component listens for.
  await page.evaluate(() => {
    const evt = new Event('beforeinstallprompt') as Event & {
      prompt: () => Promise<void>;
      userChoice: Promise<{ outcome: string }>;
    };
    evt.prompt = () => Promise.resolve();
    evt.userChoice = Promise.resolve({ outcome: 'accepted' });
    window.dispatchEvent(evt);
  });

  await expect(page.getByRole('button', { name: /install/i })).toBeVisible({ timeout: 10_000 });
  await expect(page.getByRole('button', { name: /don't show again|no volver a mostrar/i })).toBeVisible();
});

test('@pwa "don\'t show again" persists in localStorage and hides the banner @flaky', async ({ page }) => {
  await page.goto('/');

  // Synthesize the install-eligibility event.
  await page.evaluate(() => {
    const evt = new Event('beforeinstallprompt') as Event & {
      prompt: () => Promise<void>;
      userChoice: Promise<{ outcome: string }>;
    };
    evt.prompt = () => Promise.resolve();
    evt.userChoice = Promise.resolve({ outcome: 'accepted' });
    window.dispatchEvent(evt);
  });

  // Banner should be visible with the "Don't show again" button.
  const banner = page.locator('section[aria-label]');
  await expect(banner).toBeVisible({ timeout: 10_000 });
  const neverShowBtn = page.getByRole('button', { name: /don't show again|no volver a mostrar/i });
  await expect(neverShowBtn).toBeVisible();

  // localStorage should be empty before clicking.
  const beforeValue = await page.evaluate(() => localStorage.getItem('ga10_pwa_install_snooze'));
  expect(beforeValue).toBeNull();

  // Click "Don't show again".
  await neverShowBtn.click();

  // Banner should disappear.
  await expect(banner).not.toBeVisible();

  // localStorage should hold the 'never' sentinel.
  const afterValue = await page.evaluate(() => localStorage.getItem('ga10_pwa_install_snooze'));
  expect(afterValue).toBe('never');

  // Re-dispatching beforeinstallprompt must NOT bring the banner back.
  await page.evaluate(() => {
    const evt = new Event('beforeinstallprompt') as Event & {
      prompt: () => Promise<void>;
      userChoice: Promise<{ outcome: string }>;
    };
    evt.prompt = () => Promise.resolve();
    evt.userChoice = Promise.resolve({ outcome: 'accepted' });
    window.dispatchEvent(evt);
  });
  await expect(banner).not.toBeVisible();
});
