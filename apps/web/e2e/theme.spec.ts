import { test, expect } from '@playwright/test';

test.describe('Theme selector', () => {
  test('theme selector button is visible in topbar', async ({ page }) => {
    await page.goto('/');
    // ThemeSelector renders a round color swatch button in the topbar
    const themeBtn = page.getByRole('button', { name: /select theme|theme/i });
    await expect(themeBtn).toBeVisible();
  });

  test('clicking theme button opens colour palette', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: /select theme|theme/i }).click();
    // Five colour circles appear
    await expect(page.getByRole('button', { name: /default|ocean|forest|sunset|midnight/i }).first()).toBeVisible();
  });

  test('selecting Ocean theme applies data-theme attribute', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: /select theme|theme/i }).click();
    await page.getByRole('button', { name: 'Ocean' }).click();
    // The html element should have data-theme="ocean" applied by applyTheme()
    const dataTheme = await page.evaluate(() => document.documentElement.getAttribute('data-theme'));
    expect(dataTheme).toBe('ocean');
  });

  test('theme persists across page navigation', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: /select theme|theme/i }).click();
    await page.getByRole('button', { name: 'Forest' }).click();
    // Navigate away and back
    await page.goto('/beneficiaries');
    await page.goto('/');
    const dataTheme = await page.evaluate(() => document.documentElement.getAttribute('data-theme'));
    expect(dataTheme).toBe('forest');
  });
});
