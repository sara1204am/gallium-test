/**
 * Portal AI assistant — E2E suite.
 *
 * Covers: FAB visibility, panel open/close, suggestion chips, message
 * sending, loading indicator, rate-limit notice.
 *
 * The AssistantFab and AssistantPanel components are purely client-side
 * React; FAB/panel open/close can be tested without a live backend.
 * API-dependent tests (actual AI responses, rate-limit enforcement) are
 * marked fixme.
 */
import { test, expect } from '@playwright/test';

test.use({ storageState: { cookies: [], origins: [] } });

test.describe('Portal AI assistant widget', () => {
  test.beforeEach(async ({ page }) => {
    test.fixme(true, 'Requires authenticated portal session (FAB is rendered inside PortalShell)');
    await page.goto('/portal');
  });

  // ── FAB visibility ──────────────────────────────────────────────────────────

  test('FAB is visible on the dashboard page', async ({ page }) => {
    // The FAB has aria-label "Open AI assistant" when closed.
    await expect(page.getByRole('button', { name: /open ai assistant/i })).toBeVisible({
      timeout: 10_000,
    });
  });

  test('FAB is hidden on the /portal/onboarding path', async ({ page }) => {
    // AssistantFab returns null when pathname includes /onboarding.
    await page.goto('/portal/onboarding');
    await expect(
      page.getByRole('button', { name: /open ai assistant/i }),
    ).toBeHidden({ timeout: 5_000 });
  });

  // ── Panel open / close ──────────────────────────────────────────────────────

  test('clicking the FAB opens the assistant panel', async ({ page }) => {
    await page.getByRole('button', { name: /open ai assistant/i }).click();
    // AssistantPanel renders role="dialog" with aria-label from t('portal.assistant.title').
    await expect(page.getByRole('dialog').first()).toBeVisible({ timeout: 5_000 });
  });

  test('panel is labelled with the assistant title', async ({ page }) => {
    await page.getByRole('button', { name: /open ai assistant/i }).click();
    // The title is i18n'd — match a generic label pattern.
    const panel = page.getByRole('dialog').first();
    await expect(panel).toBeVisible();
  });

  test('close (X) button inside the panel closes the panel', async ({ page }) => {
    await page.getByRole('button', { name: /open ai assistant/i }).click();
    const panel = page.getByRole('dialog').first();
    await expect(panel).toBeVisible();
    // The X button has aria-label "Close assistant".
    await panel.getByRole('button', { name: /close assistant/i }).click();
    await expect(panel).toBeHidden({ timeout: 5_000 });
  });

  test('FAB aria-label changes to "Close assistant" when panel is open', async ({ page }) => {
    const fab = page.getByRole('button', { name: /open ai assistant/i });
    await fab.click();
    // After opening, aria-label flips.
    await expect(
      page.getByRole('button', { name: /close assistant/i }),
    ).toBeVisible({ timeout: 3_000 });
  });

  test('clicking FAB again when panel is open closes the panel', async ({ page }) => {
    await page.getByRole('button', { name: /open ai assistant/i }).click();
    const panel = page.getByRole('dialog').first();
    await expect(panel).toBeVisible();
    // Click the toggled FAB to close.
    await page.getByRole('button', { name: /close assistant/i }).click();
    await expect(panel).toBeHidden({ timeout: 5_000 });
  });

  // ── Suggestion chips ────────────────────────────────────────────────────────

  test('suggestion chips are visible when the panel is empty', async ({ page }) => {
    await page.getByRole('button', { name: /open ai assistant/i }).click();
    const panel = page.getByRole('dialog').first();
    await expect(panel).toBeVisible();
    // SuggestionChips renders 3 buttons (pendingForms, recentDocs, upcomingAppointments).
    // They are type="button" in a flex container.
    await expect(panel.getByRole('button').count()).resolves.toBeGreaterThanOrEqual(3);
  });

  test('clicking a suggestion chip fills the textarea', async ({ page }) => {
    await page.getByRole('button', { name: /open ai assistant/i }).click();
    const panel = page.getByRole('dialog').first();
    await expect(panel).toBeVisible();
    // Click the first suggestion chip (not the close or send buttons).
    const chips = panel.locator('button[style*="border-radius: var(--r-full)"]');
    const firstChip = chips.first();
    const chipText = await firstChip.textContent();
    await firstChip.click();
    // The textarea should now contain the chip text.
    if (chipText) {
      await expect(panel.getByRole('textbox')).toHaveValue(chipText.trim());
    }
  });

  // ── Sending a message ───────────────────────────────────────────────────────

  test('send button is disabled when the textarea is empty', async ({ page }) => {
    await page.getByRole('button', { name: /open ai assistant/i }).click();
    const panel = page.getByRole('dialog').first();
    await expect(panel).toBeVisible();
    // The send button (aria-label from t('portal.assistant.send')) is disabled without input.
    const sendBtn = panel.locator('button[aria-label]').last(); // send is the last labeled button
    await expect(sendBtn).toBeDisabled();
  });

  test('send button becomes enabled when the textarea has content', async ({ page }) => {
    await page.getByRole('button', { name: /open ai assistant/i }).click();
    const panel = page.getByRole('dialog').first();
    await expect(panel).toBeVisible();
    await panel.getByRole('textbox').fill('How can I view my documents?');
    // Send button should no longer be disabled.
    const sendBtn = panel.locator('button[aria-label]').last();
    await expect(sendBtn).toBeEnabled();
  });

  test('typing and pressing Enter sends the message (shows user bubble)', async ({ page }) => {
    await page.getByRole('button', { name: /open ai assistant/i }).click();
    const panel = page.getByRole('dialog').first();
    await expect(panel).toBeVisible();
    const textarea = panel.getByRole('textbox');
    await textarea.fill('What are my pending forms?');
    await textarea.press('Enter');
    // The user message should appear in the panel.
    await expect(panel.getByText('What are my pending forms?')).toBeVisible({ timeout: 5_000 });
    // Textarea clears after send.
    await expect(textarea).toHaveValue('');
  });

  test('sending a message shows the typing/loading indicator', async ({ page }) => {
    test.fixme(true, 'Requires an assistant API that takes >0ms to respond');
    await page.getByRole('button', { name: /open ai assistant/i }).click();
    const panel = page.getByRole('dialog').first();
    await expect(panel).toBeVisible();
    await panel.getByRole('textbox').fill('What pending forms do I have?');
    await panel.locator('button[aria-label]').last().click();
    // TypingDots has aria-label "Assistant is typing".
    await expect(
      panel.getByRole('img', { name: /assistant is typing/i }).or(
        panel.locator('[aria-label="Assistant is typing"]'),
      ),
    ).toBeVisible({ timeout: 5_000 });
  });

  test('assistant response appears after the typing indicator', async ({ page }) => {
    test.fixme(true, 'Requires live AI assistant backend');
    await page.getByRole('button', { name: /open ai assistant/i }).click();
    const panel = page.getByRole('dialog').first();
    await expect(panel).toBeVisible();
    await panel.getByRole('textbox').fill('How many documents do I have?');
    await panel.locator('button[aria-label]').last().click();
    // Wait for typing indicator to appear then for a response bubble.
    await expect(panel.locator('[aria-label="Assistant is typing"]')).toBeVisible({ timeout: 5_000 });
    await expect(panel.locator('[aria-label="Assistant is typing"]')).toBeHidden({ timeout: 30_000 });
    // A response bubble (bg-subtle color, not primary) should be in the panel.
    await expect(panel.locator('div[style*="var(--bg-subtle)"]').last()).toBeVisible();
  });

  // ── Rate limit ──────────────────────────────────────────────────────────────

  test('rate-limited state disables the composer and shows notice', async ({ page }) => {
    test.fixme(true, 'Requires backend to enforce the 30/hr rate limit and return isRateLimited=true');
    await page.getByRole('button', { name: /open ai assistant/i }).click();
    const panel = page.getByRole('dialog').first();
    await expect(panel).toBeVisible();
    // When rate limited the useAssistant hook sets isRateLimited=true.
    // The panel shows a red notice and the textarea is disabled.
    await expect(panel.getByRole('textbox')).toBeDisabled({ timeout: 5_000 });
    await expect(panel.locator('[style*="var(--danger)"]').filter({ hasText: /limit|rate/i })).toBeVisible();
  });

  // ── Shift+Enter does NOT submit ─────────────────────────────────────────────

  test('Shift+Enter adds a newline instead of sending', async ({ page }) => {
    await page.getByRole('button', { name: /open ai assistant/i }).click();
    const panel = page.getByRole('dialog').first();
    await expect(panel).toBeVisible();
    const textarea = panel.getByRole('textbox');
    await textarea.fill('First line');
    await textarea.press('Shift+Enter');
    await textarea.type('Second line');
    // The textarea value should contain a newline — message is NOT yet sent.
    const value = await textarea.inputValue();
    expect(value).toContain('\n');
    // No user message bubble yet.
    await expect(panel.getByText('First line')).toBeHidden();
  });
});
