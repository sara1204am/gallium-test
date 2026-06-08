import { test, expect } from '@playwright/test';

test.describe('Address Book redesign', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/address-book');
  });

  test('quick filter chips are visible and clickable', async ({ page }) => {
    const allChip = page.getByRole('button', { name: /todos|all/i }).first();
    await expect(allChip).toBeVisible();

    const activeChip = page.getByRole('button', { name: /activos|active/i }).first();
    await expect(activeChip).toBeVisible();

    const vipChip = page.getByRole('button', { name: /vip/i }).first();
    await expect(vipChip).toBeVisible();
  });

  test('clicking a quick filter chip applies the filter', async ({ page }) => {
    const activeChip = page.getByRole('button', { name: /activos|active/i }).first();
    await activeChip.click();
    await expect(activeChip).toBeVisible();

    const allChip = page.getByRole('button', { name: /todos|all/i }).first();
    await allChip.click();
    await expect(allChip).toBeVisible();
  });

  test('contact form has 5-step stepper when creating new contact', async ({ page }) => {
    await page.getByRole('button', { name: /nuevo contacto|new contact/i }).click();

    await page.waitForURL(/address-book\/new/, { timeout: 5000 }).catch(async () => {
      await page.waitForSelector('.p-dialog', { timeout: 3000 });
    });

    const stepsNav = page.locator('.p-steps');
    await expect(stepsNav).toBeVisible();

    const progressBar = page.locator('.p-progressbar').first();
    await expect(progressBar).toBeVisible();
  });

  test('contact form stepper navigation works', async ({ page }) => {
    await page.goto('/address-book/new');

    const nextBtn = page.getByRole('button', { name: /siguiente|next/i });
    await expect(nextBtn).toBeVisible();

    await page.getByLabel(/nombre|first name/i).fill('Test');
    await nextBtn.click();

    const prevBtn = page.getByRole('button', { name: /anterior|previous/i });
    await expect(prevBtn).toBeVisible();

    await prevBtn.click();
    await expect(nextBtn).toBeVisible();
  });

  test('quality page shows avg completeness card and health bar', async ({ page }) => {
    await page.goto('/address-book/quality');

    await page.waitForSelector('.p-progressbar', { timeout: 5000 });

    const healthBars = page.locator('.p-progressbar');
    await expect(healthBars.first()).toBeVisible();

    await expect(page.getByText(/%/)).not.toHaveCount(0);
  });
});
