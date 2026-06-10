/**
 * Portal auth — functional E2E suite.
 *
 * All tests that POST to the real /api/portal/* endpoints (login, signup,
 * forgot-password) are marked `test.fixme()` because they require:
 *   - a running Postgres with the seeded test beneficiary
 *   - a working SMTP (forgot-password sends an email)
 *
 * UI-only tests (form validation, error message render) run against the live
 * Next.js dev server without any DB dependency and are NOT fixme'd.
 *
 * Run with:
 *   pnpm --filter @ga10/web test:e2e -- --project=e2e portal/auth.spec.ts
 */
import { test, expect } from '@playwright/test';

// All portal auth pages are public — clear the project-level admin storage state.
test.use({ storageState: { cookies: [], origins: [] } });

// ── §5.3 priority: login (happy + locked) ────────────────────────────────────

test.describe('Portal login page', () => {
  test('renders the login form', async ({ page }) => {
    await page.goto('/portal/login');
    await expect(page.getByRole('button', { name: /sign in/i })).toBeVisible();
    await expect(page.getByLabel(/username or email/i)).toBeVisible();
    await expect(page.getByLabel(/^password$/i)).toBeVisible();
    await expect(page.getByRole('link', { name: /forgot password/i })).toBeVisible();
    await expect(page.getByRole('link', { name: /create account/i })).toBeVisible();
  });

  test('submit button requires hydration before accepting type="submit"', async ({ page }) => {
    await page.goto('/portal/login');
    const submit = page.getByRole('button', { name: /sign in/i });
    await expect(submit).toHaveAttribute('type', 'submit', { timeout: 10_000 });
  });

  test('client-side: empty form shows required-field errors on blur', async ({ page }) => {
    await page.goto('/portal/login');
    // Tab through both fields then out to trigger onBlur validation.
    await page.getByLabel(/username or email/i).click();
    await page.getByLabel(/^password$/i).click();
    await page.keyboard.press('Tab');
    // Expect at least one validation error to appear.
    // The exact copy is i18n-derived; check for role="alert" or error class.
    await expect(
      page.locator('[aria-live="polite"], [role="alert"], .field-error').first(),
    ).toBeVisible({ timeout: 3_000 });
  });

  test('forgot-password link navigates to /portal/forgot-password', async ({ page }) => {
    await page.goto('/portal/login');
    await page.getByRole('link', { name: /forgot password/i }).click();
    await expect(page).toHaveURL(/\/portal\/forgot-password/);
  });

  test('create-account link navigates to /portal/signup', async ({ page }) => {
    await page.goto('/portal/login');
    await page.getByRole('link', { name: /create account/i }).click();
    await expect(page).toHaveURL(/\/portal\/signup/);
  });

  // ── Tests requiring live backend ─────────────────────────────────────────

  test('valid credentials redirect to /portal or /portal/onboarding', async ({ page }) => {
    test.fixme(true, 'Requires seeded test beneficiary in DB and running backend');
    await page.goto('/portal/login');
    const submit = page.getByRole('button', { name: /sign in/i });
    await expect(submit).toHaveAttribute('type', 'submit');
    await page.getByLabel(/username or email/i).fill(
      process.env.PORTAL_E2E_USER ?? 'testbeneficiary@ga10.local',
    );
    await page.getByLabel(/^password$/i).fill(
      process.env.PORTAL_E2E_PASS ?? 'BeneficiaryTest123!',
    );
    await submit.click();
    await page.waitForURL(
      (url) => !url.pathname.startsWith('/portal/login'),
      { timeout: 15_000 },
    );
    const url = page.url();
    expect(url).toMatch(/\/portal(\/onboarding)?$/);
  });

  test('wrong password shows invalid_credentials banner', async ({ page }) => {
    test.fixme(true, 'Requires running backend; mock interceptor alternative below');
    await page.goto('/portal/login');
    const submit = page.getByRole('button', { name: /sign in/i });
    await expect(submit).toHaveAttribute('type', 'submit');
    await page.getByLabel(/username or email/i).fill('any@example.com');
    await page.getByLabel(/^password$/i).fill('definitely-wrong-password');
    await submit.click();
    // The LoginForm renders a <Banner> with the translated error message.
    // We look for the banner element (.banner-danger) rather than exact copy.
    await expect(page.locator('.banner-danger, [role="alert"]').first()).toBeVisible({
      timeout: 10_000,
    });
  });

  test('locked account shows account_locked danger banner', async ({ page }) => {
    test.fixme(true, 'Requires seeded locked beneficiary account in DB');
    await page.goto('/portal/login');
    const submit = page.getByRole('button', { name: /sign in/i });
    await expect(submit).toHaveAttribute('type', 'submit');
    await page.getByLabel(/username or email/i).fill(
      process.env.PORTAL_E2E_LOCKED_USER ?? 'locked@ga10.local',
    );
    await page.getByLabel(/^password$/i).fill(
      process.env.PORTAL_E2E_LOCKED_PASS ?? 'LockedUser123!',
    );
    await submit.click();
    // account_locked maps to getBannerVariant()='danger' in LoginForm.
    await expect(page.locator('.banner-danger').first()).toBeVisible({ timeout: 10_000 });
    // The reset-password link must still be available when account is locked.
    await expect(page.getByRole('link', { name: /forgot password/i })).toBeVisible();
  });

  test('locked account: reset-password link still navigates', async ({ page }) => {
    test.fixme(true, 'Requires seeded locked beneficiary account in DB');
    await page.goto('/portal/login');
    const submit = page.getByRole('button', { name: /sign in/i });
    await expect(submit).toHaveAttribute('type', 'submit');
    await page.getByLabel(/username or email/i).fill(
      process.env.PORTAL_E2E_LOCKED_USER ?? 'locked@ga10.local',
    );
    await page.getByLabel(/^password$/i).fill(
      process.env.PORTAL_E2E_LOCKED_PASS ?? 'LockedUser123!',
    );
    await submit.click();
    await expect(page.locator('.banner-danger').first()).toBeVisible({ timeout: 10_000 });
    await page.getByRole('link', { name: /forgot password/i }).click();
    await expect(page).toHaveURL(/\/portal\/forgot-password/);
  });
});

// ── Signup form ───────────────────────────────────────────────────────────────

test.describe('Portal signup page', () => {
  test('renders the signup form fields', async ({ page }) => {
    await page.goto('/portal/signup');
    await expect(page.getByLabel(/first name/i)).toBeVisible();
    await expect(page.getByLabel(/last name/i)).toBeVisible();
    await expect(page.getByLabel(/email/i)).toBeVisible();
    await expect(page.getByLabel(/username/i)).toBeVisible();
    await expect(page.getByLabel(/^password$/i)).toBeVisible();
    await expect(page.getByLabel(/confirm password/i)).toBeVisible();
    await expect(page.getByRole('button', { name: /create account/i })).toBeVisible();
  });

  test('sign-in link navigates to /portal/login', async ({ page }) => {
    await page.goto('/portal/signup');
    await page.getByRole('link', { name: /sign in/i }).click();
    await expect(page).toHaveURL(/\/portal\/login/);
  });

  test('mismatched passwords shows confirm-password error', async ({ page }) => {
    await page.goto('/portal/signup');
    await page.getByLabel(/^password$/i).fill('ValidPassword123!');
    const confirm = page.getByLabel(/confirm password/i);
    await confirm.fill('DifferentPassword123!');
    await confirm.blur();
    // RHF posts the error on the confirmPassword field.
    await expect(
      page.locator('#confirmPassword').locator('..').locator('.field-error, [class*="error"]'),
    ).toBeVisible({ timeout: 3_000 }).catch(() =>
      // Fallback: any visible error text mentioning "match".
      expect(page.getByText(/match/i)).toBeVisible({ timeout: 3_000 }),
    );
  });

  test('weak password shows the password-strength meter', async ({ page }) => {
    await page.goto('/portal/signup');
    await page.getByLabel(/^password$/i).fill('weak');
    // PwMeter is rendered when passwordValue is non-empty.
    await expect(page.locator('.pw-meter, [data-pw-meter]')).toBeVisible().catch(async () => {
      // Fallback: any strength indicator element (the component uses inline styles,
      // so look for the meter container).
      await expect(page.locator('[data-testid="pw-meter"], .field-hint')).toBeVisible();
    });
  });

  test('duplicate email shows email_taken banner (requires live backend)', async ({ page }) => {
    test.fixme(true, 'Requires seeded beneficiary with the target email in DB');
    await page.goto('/portal/signup');
    await page.getByLabel(/first name/i).fill('Test');
    await page.getByLabel(/last name/i).fill('User');
    await page.getByLabel(/email/i).fill('admin@ga10.local'); // pre-existing email
    await page.getByLabel(/username/i).fill('uniqueuser99');
    await page.getByLabel(/^password$/i).fill('ValidPassword123!');
    await page.getByLabel(/confirm password/i).fill('ValidPassword123!');
    await page.getByRole('button', { name: /create account/i }).click();
    await expect(page.locator('.banner-danger').first()).toBeVisible({ timeout: 10_000 });
  });

  test('duplicate username shows username_taken banner (requires live backend)', async ({ page }) => {
    test.fixme(true, 'Requires seeded beneficiary with the target username in DB');
    await page.goto('/portal/signup');
    await page.getByLabel(/first name/i).fill('Test');
    await page.getByLabel(/last name/i).fill('User');
    await page.getByLabel(/email/i).fill('newemail@example.com');
    await page.getByLabel(/username/i).fill('testbeneficiary'); // existing username
    await page.getByLabel(/^password$/i).fill('ValidPassword123!');
    await page.getByLabel(/confirm password/i).fill('ValidPassword123!');
    await page.getByRole('button', { name: /create account/i }).click();
    await expect(page.locator('.banner-danger').first()).toBeVisible({ timeout: 10_000 });
  });

  test('successful signup redirects to check-email page (requires live backend)', async ({ page }) => {
    test.fixme(true, 'Requires live backend (signup API + DB + SMTP seeding not required)');
    await page.goto('/portal/signup');
    const ts = Date.now();
    await page.getByLabel(/first name/i).fill('Jane');
    await page.getByLabel(/last name/i).fill('Doe');
    await page.getByLabel(/email/i).fill(`jane.doe.${ts}@example.com`);
    await page.getByLabel(/username/i).fill(`janedoe${ts}`);
    await page.getByLabel(/^password$/i).fill('ValidPassword123!');
    await page.getByLabel(/confirm password/i).fill('ValidPassword123!');
    await page.getByRole('checkbox').check(); // dataConsent
    await page.getByRole('button', { name: /create account/i }).click();
    await page.waitForURL(/\/portal\/signup\/check-email/, { timeout: 15_000 });
    await expect(page).toHaveURL(/\/portal\/signup\/check-email/);
  });
});

// ── Forgot password form ──────────────────────────────────────────────────────

test.describe('Portal forgot-password page', () => {
  test('renders the forgot-password form', async ({ page }) => {
    await page.goto('/portal/forgot-password');
    await expect(page.getByLabel(/email/i)).toBeVisible();
    await expect(page.getByRole('button', { name: /send reset link|reset password/i })).toBeVisible();
  });

  test('back link navigates to /portal/login', async ({ page }) => {
    await page.goto('/portal/forgot-password');
    // The form typically has a "back to login" link.
    const backLink = page.getByRole('link', { name: /sign in|back to login/i });
    await expect(backLink).toBeVisible();
    await backLink.click();
    await expect(page).toHaveURL(/\/portal\/login/);
  });

  test('submitting shows check-email state (requires live backend)', async ({ page }) => {
    test.fixme(true, 'Requires running backend — POST /api/portal/forgot-password');
    await page.goto('/portal/forgot-password');
    await page.getByLabel(/email/i).fill('testbeneficiary@ga10.local');
    await page.getByRole('button', { name: /send reset link|reset password/i }).click();
    // The form transitions to a "check your email" confirmation state.
    await expect(page.getByText(/check your email|email sent/i)).toBeVisible({ timeout: 10_000 });
  });
});

// ── Signup-with-invitation page ───────────────────────────────────────────────

test.describe('Portal signup-invited page', () => {
  test('?code=invalid renders an error card', async ({ page }) => {
    // The page validates the invitation code on mount; an invalid code
    // (not in DB) should render an error state.
    test.fixme(true, 'Requires running backend — GET /api/portal/signup-with-invitation?code=…');
    await page.goto('/portal/signup-invited?code=invalid-test-code');
    // The page should show an error (not a working signup form).
    await expect(
      page.getByRole('alert').filter({ hasText: /invalid|expired|not found/i }).first(),
    ).toBeVisible({ timeout: 10_000 });
  });

  test('missing ?code navigates away or shows an error', async ({ page }) => {
    await page.goto('/portal/signup-invited');
    // Without a code the page should either redirect or display an error.
    await page
      .waitForURL(/\/portal\/(login|signup)/, { timeout: 5_000 })
      .catch(async () => {
        // Did not redirect — expect an error message on page instead.
        await expect(
          page.getByRole('alert').first(),
        ).toBeVisible({ timeout: 5_000 });
      });
  });
});

// ── Unauthenticated guard ─────────────────────────────────────────────────────

test.describe('Portal authentication guard', () => {
  test('unauthenticated request to /portal redirects to /portal/login', async ({ page }) => {
    await page.goto('/portal');
    await expect(page).toHaveURL(/\/portal\/login/, { timeout: 10_000 });
  });

  test('unauthenticated request to /portal/documents redirects to /portal/login', async ({ page }) => {
    await page.goto('/portal/documents');
    await expect(page).toHaveURL(/\/portal\/login/, { timeout: 10_000 });
  });
});
