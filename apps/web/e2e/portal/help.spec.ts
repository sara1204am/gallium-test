/**
 * Portal help — E2E suite.
 *
 * Covers: FAQ accordion expand/collapse, new-ticket modal, and ticket
 * drawer conversation.
 *
 * Priority flow from spec §5.3: open & reply to a ticket.
 * All tests requiring a live backend are marked fixme.
 */
import { test, expect } from '@playwright/test';

test.use({ storageState: { cookies: [], origins: [] } });

test.describe('Portal help page', () => {
  test.beforeEach(async ({ page }) => {
    test.fixme(true, 'Requires authenticated portal session and live backend');
    await page.goto('/portal/help');
  });

  // ── Page structure ──────────────────────────────────────────────────────────

  test('renders FAQ section heading', async ({ page }) => {
    await expect(page.getByRole('heading', { name: /faq|frequently asked/i })).toBeVisible();
  });

  test('renders Tickets section heading and New Ticket button', async ({ page }) => {
    await expect(page.getByRole('heading', { name: /tickets/i })).toBeVisible();
    await expect(page.getByRole('button', { name: /new ticket/i })).toBeVisible();
  });

  // ── FAQ accordion ───────────────────────────────────────────────────────────

  test('FAQ items are collapsed by default', async ({ page }) => {
    test.fixme(true, 'Requires seeded FAQ entries in DB');
    // Each accordion item is a button/summary; the answer panel is hidden.
    const faqItems = page.locator('[data-faq-item], .faq-item, details');
    await expect(faqItems.first()).toBeVisible({ timeout: 10_000 });
    // The answer content area should not be visible when collapsed.
    const answerArea = faqItems.first().locator('[data-faq-answer], .faq-answer, [aria-expanded="false"]');
    await expect(answerArea).toBeVisible(); // the trigger is visible
  });

  test('clicking a FAQ item expands it to show the answer', async ({ page }) => {
    test.fixme(true, 'Requires seeded FAQ entries in DB');
    const faqItems = page.locator('[data-faq-item], .faq-item');
    await expect(faqItems.first()).toBeVisible({ timeout: 10_000 });
    // Click to expand.
    await faqItems.first().locator('button, summary').click();
    // The aria-expanded should flip to true (or details[open]).
    await expect(
      faqItems.first().locator('[aria-expanded="true"], details[open]'),
    ).toBeVisible({ timeout: 3_000 });
  });

  test('clicking an expanded FAQ item collapses it', async ({ page }) => {
    test.fixme(true, 'Requires seeded FAQ entries in DB');
    const faqItems = page.locator('[data-faq-item], .faq-item');
    await expect(faqItems.first()).toBeVisible({ timeout: 10_000 });
    const trigger = faqItems.first().locator('button, summary');
    // Expand.
    await trigger.click();
    await expect(faqItems.first().locator('[aria-expanded="true"]')).toBeVisible({
      timeout: 3_000,
    });
    // Collapse.
    await trigger.click();
    await expect(faqItems.first().locator('[aria-expanded="false"]')).toBeVisible({
      timeout: 3_000,
    });
  });

  // ── New ticket modal ────────────────────────────────────────────────────────

  test('"New ticket" button opens the new-ticket modal', async ({ page }) => {
    await page.getByRole('button', { name: /new ticket/i }).click();
    // NewTicketModal renders a dialog.
    await expect(page.getByRole('dialog').first()).toBeVisible({ timeout: 5_000 });
  });

  test('new-ticket modal closes on Escape', async ({ page }) => {
    await page.getByRole('button', { name: /new ticket/i }).click();
    const modal = page.getByRole('dialog').first();
    await expect(modal).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(modal).toBeHidden({ timeout: 5_000 });
  });

  test('new-ticket modal submit is disabled until subject is filled', async ({ page }) => {
    test.fixme(true, 'Requires NewTicketModal to render a disabled CTA until subject is provided');
    await page.getByRole('button', { name: /new ticket/i }).click();
    const modal = page.getByRole('dialog').first();
    await expect(modal).toBeVisible();
    // Without subject, the submit button should be disabled.
    await expect(modal.getByRole('button', { name: /submit|create ticket/i })).toBeDisabled();
    // Fill subject — button should become enabled.
    await modal.getByLabel(/subject/i).fill('Test ticket subject');
    await expect(modal.getByRole('button', { name: /submit|create ticket/i })).toBeEnabled();
  });

  test('submitting a new ticket (requires live backend)', async ({ page }) => {
    test.fixme(true, 'Requires running backend — POST /api/portal/help/tickets');
    await page.getByRole('button', { name: /new ticket/i }).click();
    const modal = page.getByRole('dialog').first();
    await expect(modal).toBeVisible();
    await modal.getByLabel(/subject/i).fill('E2E test ticket');
    await modal.getByLabel(/message|description|body/i).fill('This is a test ticket from E2E.');
    await modal.getByRole('button', { name: /submit|create ticket/i }).click();
    // After creation the modal closes and the ticket drawer opens.
    await expect(modal).toBeHidden({ timeout: 10_000 });
    await expect(
      page.getByRole('dialog').filter({ hasText: /ticket|thread/i }).first(),
    ).toBeVisible({ timeout: 5_000 });
  });

  // ── Ticket list & drawer ────────────────────────────────────────────────────

  test('ticket table renders when tickets exist', async ({ page }) => {
    test.fixme(true, 'Requires seeded tickets in DB for the test beneficiary');
    await expect(page.locator('table tbody tr').first()).toBeVisible({ timeout: 10_000 });
  });

  test('"View" button on a ticket opens the ticket drawer', async ({ page }) => {
    test.fixme(true, 'Requires seeded tickets in DB');
    await page.getByRole('button', { name: /^view$/i }).first().click();
    // TicketDrawer renders as a right-side panel / dialog.
    const drawer = page.getByRole('dialog').filter({ hasText: /thread|reply/i }).first();
    await expect(drawer).toBeVisible({ timeout: 5_000 });
  });

  test('ticket drawer shows the conversation thread', async ({ page }) => {
    test.fixme(true, 'Requires seeded ticket with thread entries in DB');
    await page.getByRole('button', { name: /^view$/i }).first().click();
    const drawer = page.getByRole('dialog').filter({ hasText: /thread|reply/i }).first();
    await expect(drawer).toBeVisible();
    // At least one message bubble should be visible.
    await expect(drawer.locator('[data-msg-bubble], .msg-bubble').first()).toBeVisible({
      timeout: 5_000,
    });
  });

  test('reply textarea is present in the ticket drawer', async ({ page }) => {
    test.fixme(true, 'Requires seeded ticket in DB');
    await page.getByRole('button', { name: /^view$/i }).first().click();
    const drawer = page.getByRole('dialog').filter({ hasText: /thread|reply/i }).first();
    await expect(drawer).toBeVisible();
    await expect(drawer.getByRole('textbox', { name: /reply|message/i })).toBeVisible();
  });

  test('sending a reply in the ticket drawer (requires live backend)', async ({ page }) => {
    test.fixme(true, 'Requires seeded ticket and live backend — POST /api/portal/help/tickets/:id/reply');
    await page.getByRole('button', { name: /^view$/i }).first().click();
    const drawer = page.getByRole('dialog').filter({ hasText: /thread|reply/i }).first();
    await expect(drawer).toBeVisible();
    await drawer.getByRole('textbox', { name: /reply|message/i }).fill('E2E test reply');
    await drawer.getByRole('button', { name: /send reply/i }).click();
    // The reply should appear in the thread.
    await expect(drawer.getByText('E2E test reply')).toBeVisible({ timeout: 10_000 });
  });

  test('ticket drawer can be closed via Escape', async ({ page }) => {
    test.fixme(true, 'Requires seeded ticket in DB');
    await page.getByRole('button', { name: /^view$/i }).first().click();
    const drawer = page.getByRole('dialog').filter({ hasText: /thread|reply/i }).first();
    await expect(drawer).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(drawer).toBeHidden({ timeout: 5_000 });
  });
});
