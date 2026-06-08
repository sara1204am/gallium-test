// Sync v2 / Phase F8 — shared offline E2E helpers.
//
// Centralizes the connectivity toggling + the "zero console errors" contract
// (TEST-001 AC #2) so every offline spec stays a one-liner. `setOffline` flips
// the BrowserContext's network at the CDP/network layer, which the
// SyncEngineCore + useConnectivity stack observes via `navigator.onLine` /
// fetch failures.
import type { BrowserContext, Page } from '@playwright/test';

/** Cut the browser context off the network (emulates losing connectivity). */
export async function goOffline(ctx: BrowserContext): Promise<void> {
  await ctx.setOffline(true);
  // CDP setOffline does not reliably flip `navigator.onLine` or fire the
  // `offline` event in headless Chromium, so the app's connectivity layer may
  // not enter offline mode. Force it on every open page so `selectBackend()`
  // routes writes to the outbox and the connectivity banner appears.
  for (const page of ctx.pages()) {
    await page.evaluate(() => {
      Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => false });
      window.dispatchEvent(new Event('offline'));
    });
  }
}

/** Restore the browser context's network (emulates reconnecting). */
export async function goOnline(ctx: BrowserContext): Promise<void> {
  await ctx.setOffline(false);
  for (const page of ctx.pages()) {
    await page.evaluate(() => {
      Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => true });
      window.dispatchEvent(new Event('online'));
    });
  }
}

/**
 * Collector for the "zero console errors" contract (TEST-001 AC #2).
 *
 * Attach BEFORE navigating, then assert `errors.length === 0` at the end of the
 * test. We capture both uncaught page errors and `console.error` output, which
 * is where the sync stack surfaces unexpected failures.
 */
export interface ConsoleErrorCollector {
  readonly errors: readonly string[];
}

export function collectConsoleErrors(page: Page): ConsoleErrorCollector {
  const errors: string[] = [];
  page.on('pageerror', (e) => {
    errors.push(`pageerror: ${e.message}`);
  });
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(`console.error: ${msg.text()}`);
  });
  return { errors };
}

/**
 * Convenience wrapper used by specs that only need to assert the invariant at
 * the end. Equivalent to `collectConsoleErrors`, kept to mirror the phase doc's
 * `expectNoConsoleErrors` signature.
 */
export function expectNoConsoleErrors(page: Page): ConsoleErrorCollector {
  return collectConsoleErrors(page);
}
