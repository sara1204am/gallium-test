import { AxeBuilder } from '@axe-core/playwright';
import { expect, type Page } from '@playwright/test';

// Shared helpers for the DataBrowser + Library visual-regression and a11y
// suites (Spec B §7 / QI1 / QI2). Centralizes determinism + the axe gate so
// every spec stays one-liner.

/** Snapshot date the seeded mock data is anchored to (Spec A §1.2). */
export const SNAPSHOT_TIME = new Date('2026-06-04T09:00:00.000Z');

/**
 * Freeze the clock so `relTime` ("Updated Xs ago"), seeded data and date
 * columns render deterministically. Call BEFORE `page.goto`.
 */
export async function freezeClock(page: Page, time: Date = SNAPSHOT_TIME): Promise<void> {
  await page.clock.install({ time });
}

/** Wait for fonts + paint to settle before a screenshot assertion. */
export async function settleForSnapshot(page: Page): Promise<void> {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.evaluate(() => document.fonts.ready);
}

/**
 * Assert zero serious/critical axe violations on the current page (CI-blocking
 * per QI2). Scope can be narrowed with a CSS selector.
 */
export async function expectNoA11yViolations(page: Page, selector?: string): Promise<void> {
  let builder = new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']);
  if (selector) builder = builder.include(selector);
  const results = await builder.analyze();
  const blocking = results.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
  expect(blocking, blocking.map((v) => `${v.id}: ${v.help}`).join('\n')).toEqual([]);
}
