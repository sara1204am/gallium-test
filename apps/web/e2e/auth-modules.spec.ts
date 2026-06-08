import { expect, test, type Page } from '@playwright/test';
import { settleForSnapshot } from './_helpers/visual';

// Auth Modules redesign — functional + visual coverage for the four
// unauthenticated screens (login / signup / forgot / reset). These run
// UNAUTHENTICATED (storageState cleared) and stub /api/auth/* per scenario so
// each outcome branch is deterministic without a live backend. The auth pages
// themselves render with defaults even when system-settings lookups fail
// (AuthScreen swallows those errors), so no DB is required for the page shell.

test.use({ storageState: { cookies: [], origins: [] } });

/** Stub /api/auth/me so the login "already signed in" probe resolves to 401. */
async function stubAnonymous(page: Page) {
  await page.route('**/api/auth/me', (route) =>
    route.fulfill({ status: 401, contentType: 'application/json', body: JSON.stringify({ error: { code: 'token_missing' } }) }),
  );
}

function stub(page: Page, url: string, status: number, body: unknown) {
  return page.route(url, (route) =>
    route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) }),
  );
}

/**
 * Navigate to an auth screen and wait until its form has hydrated. The shared
 * SubmitButton renders as a plain `type="button"` during SSR and flips to
 * `type="submit"` from a mount effect, so interacting (fill/click) only once
 * the named submit button reports `type="submit"` guarantees React's onChange/
 * onSubmit handlers are attached — otherwise a fast click races the browser's
 * native form submission and the assertions never see the expected outcome.
 */
async function gotoReady(page: Page, path: string, submitName: string) {
  await page.goto(path);
  await expect(page.getByRole('button', { name: submitName, exact: true })).toHaveAttribute('type', 'submit');
}

test.describe('Auth modules — Login', () => {
  test('renders and shows inline validation on empty submit', async ({ page }) => {
    await stubAnonymous(page);
    await gotoReady(page, '/login', 'Sign in');
    await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();

    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
    await expect(page.getByText('Enter a valid email.')).toBeVisible();
    await expect(page.getByText('Password is required.')).toBeVisible();
  });

  test('shows error banner + shake on invalid credentials', async ({ page }) => {
    await stubAnonymous(page);
    await stub(page, '**/api/auth/login', 401, { error: { code: 'invalid_credentials' } });
    await gotoReady(page, '/login', 'Sign in');

    await page.getByLabel('Email', { exact: true }).fill('admin@gallium.app');
    await page.getByLabel('Password', { exact: true }).fill('whatever-pass');
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();

    // The form surfaces the error both as a toast and an inline banner (both
    // role="alert"); anchor on the exact banner copy to disambiguate.
    const banner = page.getByRole('alert').filter({ hasText: /^Wrong email or password\.$/ });
    await expect(banner).toBeVisible();
  });

  test('rate-limit shows warning banner and disables submit with a countdown', async ({ page }) => {
    await stubAnonymous(page);
    await stub(page, '**/api/auth/login', 429, { error: { code: 'rate_limited' } });
    await gotoReady(page, '/login', 'Sign in');

    await page.getByLabel('Email', { exact: true }).fill('admin@gallium.app');
    await page.getByLabel('Password', { exact: true }).fill('whatever-pass');
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();

    await expect(page.getByText('Too many attempts')).toBeVisible();
    await expect(page.getByRole('button', { name: /Sign in$/ })).toBeDisabled();
  });
});

test.describe('Auth modules — Signup', () => {
  test('password checklist toggles rules as the password gets stronger', async ({ page }) => {
    await gotoReady(page, '/signup', 'Create account');
    await expect(page.getByRole('heading', { name: 'Create your account' })).toBeVisible();

    const pw = page.getByLabel('Password', { exact: true });
    await pw.fill('short');
    // No rule met yet (too short, no number, no symbol).
    await expect(page.getByText('At least 12 characters')).toBeVisible();

    await pw.fill('abcdefghijkl1!');
    // 12+ chars, a number and a symbol → the "length" rule row should be marked met.
    const lenRule = page.locator('.pw-rule', { hasText: 'At least 12 characters' });
    await expect(lenRule).toHaveClass(/met/);
  });

  test('email-taken shows the "sign in instead" banner', async ({ page }) => {
    await stub(page, '**/api/auth/signup', 409, { error: { code: 'email_taken' } });
    await gotoReady(page, '/signup', 'Create account');

    await page.getByLabel('Email', { exact: true }).fill('taken@gallium.app');
    await page.getByLabel('Password', { exact: true }).fill('abcdefghijkl1!');
    await page.getByRole('button', { name: 'Create account' }).click();

    await expect(page.getByText('Email already registered')).toBeVisible();
    await expect(page.getByRole('link', { name: 'Sign in instead' })).toBeVisible();
  });
});

test.describe('Auth modules — Forgot password', () => {
  test('anti-enumeration: always shows the sent state with a masked email', async ({ page }) => {
    await stub(page, '**/api/auth/forgot-password', 200, { ok: true });
    await gotoReady(page, '/forgot-password', 'Send reset link');
    await expect(page.getByRole('heading', { name: 'Reset your password' })).toBeVisible();

    await page.getByLabel('Email', { exact: true }).fill('alice@gallium.app');
    await page.getByRole('button', { name: 'Send reset link' }).click();

    await expect(page.getByRole('heading', { name: 'Check your inbox' })).toBeVisible();
    // Masked: first char + ••• + domain.
    await expect(page.getByText(/a•••@gallium\.app/)).toBeVisible();
  });
});

test.describe('Auth modules — Reset password', () => {
  test('mismatched confirmation shows the match error', async ({ page }) => {
    await gotoReady(page, '/reset-password/sometoken', 'Update password');
    await expect(page.getByRole('heading', { name: 'Set a new password' })).toBeVisible();

    await page.getByLabel('New password', { exact: true }).fill('abcdefghijkl1!');
    await page.getByLabel('Confirm password', { exact: true }).fill('different-9!xx');
    await page.getByRole('button', { name: 'Update password' }).click();

    await expect(page.getByText('Passwords do not match.')).toBeVisible();
  });

  test('token-invalid surfaces the invalid-link screen', async ({ page }) => {
    await stub(page, '**/api/auth/reset-password', 400, { error: { code: 'token_invalid' } });
    await gotoReady(page, '/reset-password/sometoken', 'Update password');

    await page.getByLabel('New password', { exact: true }).fill('abcdefghijkl1!');
    await page.getByLabel('Confirm password', { exact: true }).fill('abcdefghijkl1!');
    await page.getByRole('button', { name: 'Update password' }).click();

    await expect(page.getByRole('heading', { name: 'This link is no longer valid' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Request a new one' })).toBeVisible();
  });
});

// Settle an auth screen for a deterministic screenshot. Beyond the shared
// font/motion settle, the Login CTA runs a one-shot "pulse" class for ~1.7s
// after mount — React state, not a CSS animation, so toHaveScreenshot's
// `animations: 'disabled'` cannot freeze it. Wait for it to clear; on the other
// screens the locator matches nothing and this resolves immediately.
async function settleAuth(page: Page) {
  await expect(page.locator('.btn-primary.pulse')).toHaveCount(0);
  // Drop focus from the autofocused first field: its transient focus-halo is a
  // JS-state animation (not frozen by toHaveScreenshot's animations:'disabled'),
  // so leaving it focused makes the screenshot non-deterministic (~2% diff).
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await settleForSnapshot(page);
}

test.describe('Auth modules — visual baselines', () => {
  for (const [name, path] of [
    ['login', '/login'],
    ['signup', '/signup'],
    ['forgot', '/forgot-password'],
    ['reset', '/reset-password/sometoken'],
  ] as const) {
    test(`${name} default @ desktop`, async ({ page }) => {
      await stubAnonymous(page);
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.goto(path);
      await settleAuth(page);
      await expect(page).toHaveScreenshot(`auth-${name}-desktop.png`, { fullPage: true });
    });

    test(`${name} default @ mobile`, async ({ page }) => {
      await stubAnonymous(page);
      await page.setViewportSize({ width: 390, height: 844 });
      await page.goto(path);
      await settleAuth(page);
      await expect(page).toHaveScreenshot(`auth-${name}-mobile.png`, { fullPage: true });
    });
  }
});
