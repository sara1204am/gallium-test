import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

/**
 * REQ-30: accessibility guardrail. axe-core must report zero *critical*
 * violations on the renderer and the form-engine editor. We assert only on
 * the `critical` impact tier so design-level `moderate`/`minor` findings don't
 * block CI (they're tracked separately).
 */

async function criticalViolations(page: import('@playwright/test').Page) {
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa'])
    .analyze();
  return results.violations.filter((v) => v.impact === 'critical');
}

test.describe('Form Engine — accessibility', () => {
  test('the forms list has no critical axe violations', async ({ page }) => {
    await page.goto('/forms');
    await page.waitForLoadState('networkidle').catch(() => undefined);
    const critical = await criticalViolations(page);
    expect(critical, JSON.stringify(critical.map((v) => v.id))).toEqual([]);
  });

  test('the form-engine editor has no critical axe violations', async ({ page }) => {
    await page.goto('/admin/form-engine');
    await page.waitForLoadState('networkidle').catch(() => undefined);
    // Editor may redirect if the staff role lacks access — only assert when we
    // actually landed on a form-engine surface.
    if (!page.url().includes('form-engine')) test.skip(true, 'editor route not reachable for this role');
    const critical = await criticalViolations(page);
    expect(critical, JSON.stringify(critical.map((v) => v.id))).toEqual([]);
  });
});
