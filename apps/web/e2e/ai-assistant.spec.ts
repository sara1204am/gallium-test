import { type Page, expect, test } from '@playwright/test';

/**
 * Global AI Assistant — functional suite (slice 1).
 * Selectors use ARIA roles / accessible names / visible text (no CSS paths).
 * The visual-regression matrix (viewports × themes × surfaces) ships with the
 * follow-up slice.
 */

async function openPanel(page: Page) {
  await page.goto('/');
  const fab = page.getByRole('button', { name: /Open AI assistant/i });
  await expect(fab).toBeVisible();
  await fab.click();
  await expect(page.getByRole('dialog', { name: 'AI Assistant' })).toBeVisible();
}

test.describe('AI Assistant widget', () => {
  test('opens via the launcher FAB and closes via Esc', async ({ page }) => {
    await openPanel(page);
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog', { name: 'AI Assistant' })).toBeHidden();
  });

  test('opens via the ⌘J / Ctrl+J shortcut', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('button', { name: /Open AI assistant/i })).toBeVisible();
    await page.keyboard.press('Control+j');
    await expect(page.getByRole('dialog', { name: 'AI Assistant' })).toBeVisible();
  });

  test('closes when the scrim is clicked', async ({ page }) => {
    await openPanel(page);
    // The scrim sits to the left of the 400px panel.
    await page.mouse.click(40, 300);
    await expect(page.getByRole('dialog', { name: 'AI Assistant' })).toBeHidden();
  });

  test('sends a message and streams a help reply with citations', async ({ page }) => {
    await openPanel(page);
    const input = page.getByLabel('Message the assistant');
    // Hits the help/RAG branch (no report/nav keywords) → streamed reply + Sources.
    await input.fill('How do I reorganise the office hierarchy?');
    await page.getByRole('button', { name: 'Send' }).click();
    const panel = page.getByRole('dialog', { name: 'AI Assistant' });
    await expect(panel.getByText('Offices', { exact: false }).first()).toBeVisible({ timeout: 15_000 });
    await expect(panel.getByText('Sources')).toBeVisible();
  });

  test('a suggestion chip sends its prompt and yields a prefill card', async ({ page }) => {
    await openPanel(page);
    await page.getByText('Create an alert for the North office team').click();
    const panel = page.getByRole('dialog', { name: 'AI Assistant' });
    await expect(panel.getByText('Prefilled form')).toBeVisible({ timeout: 15_000 });
  });

  test('beneficiary prefill: card deep-links to the real create form with prefill', async ({ page }) => {
    await openPanel(page);
    await page.getByLabel('Message the assistant').fill('Add a beneficiary named María López');
    await page.getByRole('button', { name: 'Send' }).click();
    await page.getByRole('button', { name: /Open form/i }).click();
    // The form card router.push()es to the real intercepting /beneficiaries/new
    // route, carrying the prefill in the query (María url-encodes to Mar%C3%ADa).
    await expect(page).toHaveURL(/\/beneficiaries\/new\?.*firstName=Mar/);
  });

  test('alert prefill: card deep-links to the real create form with prefill', async ({ page }) => {
    await openPanel(page);
    await page.getByText('Create an alert for the North office team').click();
    await page.getByRole('button', { name: /Open form/i }).click();
    await expect(page).toHaveURL(/\/admin\/alerts\/new\?.*title=/);
  });

  test('opens the settings modal from the panel header', async ({ page }) => {
    await openPanel(page);
    const panel = page.getByRole('dialog', { name: 'AI Assistant' });
    await panel.getByRole('button', { name: 'Settings' }).click();
    await expect(page.getByRole('dialog', { name: 'Assistant settings' })).toBeVisible();
  });

  test('the empty input cannot be sent', async ({ page }) => {
    await openPanel(page);
    await expect(page.getByRole('button', { name: 'Send' })).toBeDisabled();
  });

  test('the topbar star toggles the launcher FAB visibility', async ({ page }) => {
    await page.goto('/');
    const fab = page.getByRole('button', { name: /Open AI assistant/i });
    await expect(fab).toBeVisible();
    await page.getByRole('button', { name: /Hide AI assistant/i }).click();
    await expect(fab).toBeHidden();
    await page.getByRole('button', { name: /Show AI assistant/i }).click();
    await expect(fab).toBeVisible();
  });
});
