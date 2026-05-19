import { test, expect } from '@playwright/test';

/** Responsive layout checks at mobile (375 px) and tablet (768 px) breakpoints. */

test.describe('Responsive — 375 px (mobile)', () => {
  test.use({ viewport: { width: 375, height: 812 } });

  test('sidebar is hidden by default on mobile', async ({ page }) => {
    await page.goto('/');
    // On mobile the aside starts translated off-screen (-translate-x-full)
    // It should not be visually visible (i.e. its bounding box is left of 0)
    const aside = page.locator('aside').first();
    await expect(aside).toBeAttached();
    const box = await aside.boundingBox();
    // Either the aside is not in viewport (x < 0) or it's fully hidden via CSS
    if (box) expect(box.x + box.width).toBeLessThanOrEqual(0);
  });

  test('hamburger menu button is visible on mobile', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('button', { name: /open menu|close menu|menu/i })).toBeVisible();
  });

  test('tapping hamburger opens sidebar on mobile', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: /open menu|close menu|menu/i }).click();
    const aside = page.locator('aside').first();
    const box = await aside.boundingBox();
    // After opening the sidebar should be visible (x >= 0)
    if (box) expect(box.x).toBeGreaterThanOrEqual(0);
  });

  test('DataBrowser switches to card view on mobile', async ({ page }) => {
    await page.goto('/beneficiaries');
    // On mobile (≤480 px) DataBrowser forces card mode — no <table> element
    await expect(page.locator('table')).not.toBeVisible();
  });
});

test.describe('Responsive — 768 px (tablet)', () => {
  test.use({ viewport: { width: 768, height: 1024 } });

  test('main navigation is accessible at 768 px', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('aside, nav').first()).toBeVisible();
  });

  test('page loads without horizontal scroll at 768 px', async ({ page }) => {
    await page.goto('/');
    const bodyWidth = await page.evaluate(() => document.body.scrollWidth);
    const viewportWidth = await page.evaluate(() => window.innerWidth);
    expect(bodyWidth).toBeLessThanOrEqual(viewportWidth + 2); // 2 px tolerance
  });
});
