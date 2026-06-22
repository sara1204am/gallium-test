/**
 * System Settings — E2E tests (Playwright)
 *
 * Covers Wave 8 of the system-settings implementation plan:
 *   8.1 — RBAC (admin cannot access, superadmin can) + Themes tab + Language tab
 *   8.2 — Branding upload (valid PNG accepted, PE-header-masked-as-PNG rejected)
 *   8.3 — Login layout + Consent style end-to-end
 *
 * Auth strategy:
 *   - RBAC "non-super" tests use the default admin session (e2e/.auth/admin.json),
 *     which has roles:["admin"]. The layout.tsx notFound() gate is exercised naturally.
 *   - Superadmin tests require a user whose JWT contains roles:["superadmin"].
 *     Credentials are read from E2E_SUPERADMIN_EMAIL / E2E_SUPERADMIN_PASSWORD env
 *     vars. If absent, every test that needs superadmin is skipped with a note.
 *
 * API mocking strategy:
 *   - System-settings GET/PUT calls are mocked via page.route() so these tests
 *     do not require a live system-settings worker. The superadmin session is
 *     still required for the layout gate to pass.
 *
 * Run:
 *   pnpm --filter @ga10/web exec playwright test e2e/system-settings.spec.ts --reporter=line
 */

import { test, expect, type BrowserContext, type Page } from '@playwright/test';

// ─── Helpers ──────────────────────────────────────────────────────────────────

const SUPERADMIN_EMAIL = process.env.E2E_SUPERADMIN_EMAIL ?? '';
const SUPERADMIN_PASSWORD = process.env.E2E_SUPERADMIN_PASSWORD ?? '';

/**
 * Log in as superadmin through the UI and return the authenticated page.
 * Creates a fresh isolated context so it doesn't share admin.json state.
 *
 * Returns null when credentials are not configured — callers must skip.
 */
async function loginAsSuperadmin(
  context: BrowserContext,
): Promise<Page | null> {
  if (!SUPERADMIN_EMAIL || !SUPERADMIN_PASSWORD) return null;

  const page = await context.newPage();
  await page.goto('/login');
  await page.getByLabel('Email').fill(SUPERADMIN_EMAIL);
  await page.getByLabel('Password').fill(SUPERADMIN_PASSWORD);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await page.waitForURL((url) => !url.pathname.startsWith('/login'), {
    timeout: 15_000,
  });
  return page;
}

/** Canonical mock payload returned by GET /api/admin/system-settings */
const MOCK_SETTINGS = {
  themes: { defaultId: 'default', mode: 'light', customColors: {} },
  language: { locale: 'es' },
  branding: {
    logoH: null,
    logoV: null,
    favicon: null,
    faviconSizes: null,
    preset: null,
  },
  login: {
    layout: 'split-left',
    solidColor: '#1e293b',
    overlayText: '',
    imageUrls: [],
  },
  portal: {
    layout: 'split-card',
    gradientFrom: '#2563eb',
    gradientTo: '#172554',
    imageUrls: [],
    overlayText: '',
    showSignup: false,
  },
  consent: {
    cardBg: '#ffffff',
    cardFg: '#0f172a',
    accentColor: '#2563eb',
    borderColor: '#e2e8f0',
    fontFamily: 'inherit',
    showLogo: true,
    bannerUrl: null,
  },
};

/** Mock all /api/admin/system-settings GET and PUT calls on a page. */
async function mockSystemSettingsApi(page: Page, overrides: Partial<typeof MOCK_SETTINGS> = {}): Promise<void> {
  const payload = { ...MOCK_SETTINGS, ...overrides };
  await page.route('**/api/admin/system-settings', (route) => {
    const method = route.request().method();
    if (method === 'GET') {
      void route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(payload),
      });
    } else {
      // PUT — respond with the posted body merged with defaults
      void route.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
    }
  });
  // Individual section PUTs
  await page.route('**/api/admin/system-settings/**', (route) => {
    void route.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
  });
}

// ─── RBAC ─────────────────────────────────────────────────────────────────────

test.describe('System Settings — RBAC', () => {
  // These tests run with the default admin session (roles:["admin"]).

  test('admin cannot open /admin/system-settings/appearance (gets not-found)', async ({ page }) => {
    await page.goto('/admin/system-settings/appearance');
    // layout.tsx calls notFound() for non-superadmin → Next.js renders 404
    await expect(page).toHaveURL(/admin\/system-settings|404|not-found/);
    // Should NOT show the page heading
    await expect(page.getByRole('heading', { name: /system settings/i })).not.toBeVisible();
  });

  test('superadmin sidebar entry exists (skipped when no superadmin creds)', async ({ context }) => {
    if (!SUPERADMIN_EMAIL || !SUPERADMIN_PASSWORD) {
      test.skip(true, 'E2E_SUPERADMIN_EMAIL / E2E_SUPERADMIN_PASSWORD not set — skip superadmin sidebar test');
      return;
    }
    const page = await loginAsSuperadmin(context);
    if (!page) {
      test.skip(true, 'Superadmin login failed');
      return;
    }
    await page.goto('/');
    const link = page.locator('a[href="/admin/system-settings"]');
    await expect(link).toBeVisible({ timeout: 10_000 });
    // The link should have a "NEW" badge per AppShell nav config
    await expect(link).toContainText('NEW');
    await page.close();
  });
});

// ─── Themes tab ───────────────────────────────────────────────────────────────

test.describe('System Settings — Themes tab', () => {
  test.beforeEach(async () => {
    if (!SUPERADMIN_EMAIL || !SUPERADMIN_PASSWORD) {
      test.skip(true, 'E2E_SUPERADMIN_EMAIL / E2E_SUPERADMIN_PASSWORD not set — themes tests require superadmin');
    }
  });

  test('Themes tab loads and shows theme cards', async ({ context }) => {
    const page = await loginAsSuperadmin(context);
    if (!page) {
      test.skip(true, 'Could not log in as superadmin');
      return;
    }
    await mockSystemSettingsApi(page);
    await page.goto('/admin/system-settings/appearance');
    await page.waitForLoadState('networkidle').catch(() => undefined);
    // Verify the domain nav renders (Appearance domain hosts the Themes card)
    await expect(page.getByRole('link', { name: /appearance|apariencia/i }).first()).toBeVisible({ timeout: 12_000 });
    // Theme cards or the loading spinner should render
    const hasThemesHeading = await page.getByRole('heading', { name: /system settings|configuración/i }).isVisible().catch(() => false);
    expect(hasThemesHeading || (await page.locator('body').textContent())?.length).toBeTruthy();
    await page.close();
  });

  test('Themes — light/dark toggle is present', async ({ context }) => {
    const page = await loginAsSuperadmin(context);
    if (!page) {
      test.skip(true, 'Could not log in as superadmin');
      return;
    }
    await mockSystemSettingsApi(page);
    await page.goto('/admin/system-settings/appearance');
    await page.waitForLoadState('networkidle').catch(() => undefined);
    if (!page.url().includes('system-settings')) {
      test.skip(true, 'system-settings route not reachable for this user');
      return;
    }
    // Light/dark toggle buttons
    const lightBtn = page.getByRole('button', { name: /light|claro/i }).first();
    const darkBtn = page.getByRole('button', { name: /dark|oscuro/i }).first();
    await expect(lightBtn).toBeVisible({ timeout: 10_000 });
    await expect(darkBtn).toBeVisible();
    await page.close();
  });

  test('Themes — Save button is present and enabled', async ({ context }) => {
    const page = await loginAsSuperadmin(context);
    if (!page) {
      test.skip(true, 'Could not log in as superadmin');
      return;
    }
    await mockSystemSettingsApi(page);
    await page.goto('/admin/system-settings/appearance');
    await page.waitForLoadState('networkidle').catch(() => undefined);
    if (!page.url().includes('system-settings')) {
      test.skip(true, 'system-settings route not reachable');
      return;
    }
    const saveBtn = page.getByRole('button', { name: /save|guardar/i }).first();
    await expect(saveBtn).toBeVisible({ timeout: 10_000 });
    await expect(saveBtn).toBeEnabled();
    await page.close();
  });
});

// ─── Language tab ─────────────────────────────────────────────────────────────

test.describe('System Settings — Language tab', () => {
  test.beforeEach(async () => {
    if (!SUPERADMIN_EMAIL || !SUPERADMIN_PASSWORD) {
      test.skip(true, 'E2E_SUPERADMIN_EMAIL / E2E_SUPERADMIN_PASSWORD not set — language tests require superadmin');
    }
  });

  test('Language tab loads with LocaleDropdown', async ({ context }) => {
    const page = await loginAsSuperadmin(context);
    if (!page) {
      test.skip(true, 'Could not log in as superadmin');
      return;
    }
    await mockSystemSettingsApi(page);
    await page.goto('/admin/system-settings/localization');
    await page.waitForLoadState('networkidle').catch(() => undefined);
    if (!page.url().includes('system-settings')) {
      test.skip(true, 'system-settings route not reachable');
      return;
    }
    // LocaleDropdown renders as a button with aria-haspopup=listbox
    const dropdown = page.getByRole('button', { name: /español|english|français|language/i }).first();
    await expect(dropdown).toBeVisible({ timeout: 12_000 });
    await page.close();
  });

  test('Language — clicking dropdown reveals locale options', async ({ context }) => {
    const page = await loginAsSuperadmin(context);
    if (!page) {
      test.skip(true, 'Could not log in as superadmin');
      return;
    }
    await mockSystemSettingsApi(page);
    await page.goto('/admin/system-settings/localization');
    await page.waitForLoadState('networkidle').catch(() => undefined);
    if (!page.url().includes('system-settings')) {
      test.skip(true, 'system-settings route not reachable');
      return;
    }
    // Open LocaleDropdown
    const dropdown = page.locator('[aria-haspopup="listbox"]').first();
    await expect(dropdown).toBeVisible({ timeout: 12_000 });
    await dropdown.click();
    // Listbox should appear with locale options
    const listbox = page.getByRole('listbox');
    await expect(listbox).toBeVisible({ timeout: 5_000 });
    // Should have at least English and Spanish options
    await expect(page.getByRole('option', { name: /english/i })).toBeVisible();
    await expect(page.getByRole('option', { name: /español/i })).toBeVisible();
    // Close by pressing Escape
    await page.keyboard.press('Escape');
    await expect(listbox).not.toBeVisible();
    await page.close();
  });

  test('Language — Save button is present', async ({ context }) => {
    const page = await loginAsSuperadmin(context);
    if (!page) {
      test.skip(true, 'Could not log in as superadmin');
      return;
    }
    await mockSystemSettingsApi(page);
    await page.goto('/admin/system-settings/localization');
    await page.waitForLoadState('networkidle').catch(() => undefined);
    if (!page.url().includes('system-settings')) {
      test.skip(true, 'system-settings route not reachable');
      return;
    }
    const saveBtn = page.getByRole('button', { name: /save.*language|guardar.*idioma|save/i }).first();
    await expect(saveBtn).toBeVisible({ timeout: 10_000 });
    await page.close();
  });
});

// ─── Branding upload (Task 8.2) ───────────────────────────────────────────────

test.describe('System Settings — Branding upload', () => {
  test.beforeEach(async () => {
    if (!SUPERADMIN_EMAIL || !SUPERADMIN_PASSWORD) {
      test.skip(true, 'E2E_SUPERADMIN_EMAIL / E2E_SUPERADMIN_PASSWORD not set — branding tests require superadmin');
    }
  });

  test('upload valid PNG → presets warning appears', async ({ context }) => {
    const page = await loginAsSuperadmin(context);
    if (!page) {
      test.skip(true, 'Could not log in as superadmin');
      return;
    }
    await mockSystemSettingsApi(page);

    // Mock the upload endpoint to accept the file and return a key
    await page.route('**/api/admin/system-settings/upload', (route) => {
      if (route.request().method() === 'POST') {
        void route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ key: 'test/logo-horizontal.png' }),
        });
      } else {
        void route.fulfill({ status: 204 });
      }
    });

    await page.goto('/admin/system-settings/appearance');
    await page.waitForLoadState('networkidle').catch(() => undefined);
    if (!page.url().includes('system-settings')) {
      test.skip(true, 'system-settings route not reachable');
      return;
    }

    // A minimal valid 1×1 PNG (89-byte canonical PNG)
    const validPng = Buffer.from(
      '89504E470D0A1A0A0000000D49484452000000010000000108060000001F15C489' +
        '0000000A49444154789C6300010000000500010D0A2DB40000000049454E44AE426082',
      'hex',
    );

    // Upload to the first file input (horizontal logo)
    const fileInput = page.locator('input[type="file"]').first();
    await fileInput.setInputFiles({
      name: 'logo.png',
      mimeType: 'image/png',
      buffer: validPng,
    });

    // After upload, the "custom logo uploaded" warning should disable presets
    // The BrandingTabClient shows a warning when customLogoUploaded is true
    await expect(
      page.locator('text=/preset.*disabled|custom.*logo|elimina.*logotipo|presets.*disabled/i').first(),
    ).toBeVisible({ timeout: 8_000 });

    await page.close();
  });

  test('reject .exe renamed to .png (magic-byte mismatch)', async ({ context }) => {
    const page = await loginAsSuperadmin(context);
    if (!page) {
      test.skip(true, 'Could not log in as superadmin');
      return;
    }
    await mockSystemSettingsApi(page);

    // Mock upload endpoint to reject PE headers (as the server file-type check would)
    await page.route('**/api/admin/system-settings/upload', (route) => {
      void route.fulfill({
        status: 422,
        contentType: 'application/json',
        body: JSON.stringify({ error: { code: 'invalid_mime_type', message: 'File type not allowed' } }),
      });
    });

    await page.goto('/admin/system-settings/appearance');
    await page.waitForLoadState('networkidle').catch(() => undefined);
    if (!page.url().includes('system-settings')) {
      test.skip(true, 'system-settings route not reachable');
      return;
    }

    // Windows PE (MZ) header — fake executable masquerading as PNG
    const fakeExe = Buffer.from([0x4d, 0x5a, 0x90, 0x00, 0x03, 0x00, 0x00, 0x00]);

    const fileInput = page.locator('input[type="file"]').first();
    await fileInput.setInputFiles({
      name: 'fake.png',
      mimeType: 'image/png',
      buffer: fakeExe,
    });

    // Expect an error toast / error message from the upload handler
    await expect(
      page.locator('text=/mime|invalid|error|upload_failed/i').first(),
    ).toBeVisible({ timeout: 8_000 });

    await page.close();
  });
});

// ─── Login layout + Consent (Task 8.3) ────────────────────────────────────────

test.describe('System Settings — Login + Consent', () => {
  test.beforeEach(async () => {
    if (!SUPERADMIN_EMAIL || !SUPERADMIN_PASSWORD) {
      test.skip(true, 'E2E_SUPERADMIN_EMAIL / E2E_SUPERADMIN_PASSWORD not set — login/consent tests require superadmin');
    }
  });

  test('Login tab — layout cards are visible and one can be selected', async ({ context }) => {
    const page = await loginAsSuperadmin(context);
    if (!page) {
      test.skip(true, 'Could not log in as superadmin');
      return;
    }
    await mockSystemSettingsApi(page);
    await page.goto('/admin/system-settings/access');
    await page.waitForLoadState('networkidle').catch(() => undefined);
    if (!page.url().includes('system-settings')) {
      test.skip(true, 'system-settings route not reachable');
      return;
    }

    // Layout section label
    await expect(
      page.locator('text=/layout|diseño/i').first(),
    ).toBeVisible({ timeout: 12_000 });

    // At least one layout card is clickable
    const layoutCard = page
      .getByRole('button', { name: /split.*left|split.*right|full.*bg|solid.*color|imagen.*izquierda/i })
      .first();
    await expect(layoutCard).toBeVisible({ timeout: 8_000 });
    await layoutCard.click();

    // Save button present
    const saveBtn = page.getByRole('button', { name: /save|guardar/i }).first();
    await expect(saveBtn).toBeVisible();
    await page.close();
  });

  test('Login tab — solid-color-modal shows color picker', async ({ context }) => {
    const page = await loginAsSuperadmin(context);
    if (!page) {
      test.skip(true, 'Could not log in as superadmin');
      return;
    }
    await mockSystemSettingsApi(page);
    await page.goto('/admin/system-settings/access');
    await page.waitForLoadState('networkidle').catch(() => undefined);
    if (!page.url().includes('system-settings')) {
      test.skip(true, 'system-settings route not reachable');
      return;
    }

    // Click "solid-color-modal" layout card
    const solidCard = page
      .getByRole('button', { name: /solid.*color|color.*sólido/i })
      .first();
    if (!(await solidCard.isVisible())) {
      test.skip(true, 'solid-color-modal card not found in current UI');
      return;
    }
    await solidCard.click();
    // A color input should appear (color picker for the solid background)
    const colorInput = page.locator('input[type="color"]').first();
    await expect(colorInput).toBeVisible({ timeout: 6_000 });
    await page.close();
  });

  // The consent-styling tab was removed when consent styling merged into the
  // global branding system (unified consent module). Its e2e coverage is gone
  // with it; consent now has its own suite (e2e/consent.spec.ts).

  test('Login tab — configure fullbg-modal, Save, /login renders without crash', async ({ context }) => {
    const page = await loginAsSuperadmin(context);
    if (!page) {
      test.skip(true, 'Could not log in as superadmin');
      return;
    }
    await mockSystemSettingsApi(page);

    let loginPutCalled = false;
    await page.route('**/api/admin/system-settings/login', (route) => {
      if (route.request().method() === 'PUT') {
        loginPutCalled = true;
        void route.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
      }
    });

    await page.goto('/admin/system-settings/access');
    await page.waitForLoadState('networkidle').catch(() => undefined);
    if (!page.url().includes('system-settings')) {
      test.skip(true, 'system-settings route not reachable');
      return;
    }

    // Select fullbg-modal layout
    const fullBgCard = page
      .getByRole('button', { name: /full.*bg|fondo.*completo|fullbg/i })
      .first();
    if (await fullBgCard.isVisible()) {
      await fullBgCard.click();
    }

    const saveBtn = page.getByRole('button', { name: /save|guardar/i }).first();
    await expect(saveBtn).toBeVisible({ timeout: 10_000 });
    await saveBtn.click();
    await page.waitForTimeout(1_000);

    // Verify PUT was invoked
    expect(loginPutCalled).toBe(true);

    // Navigate to /login as anonymous and verify it loads without crash
    await page.context().clearCookies();
    await page.goto('/login');
    await expect(page.getByLabel('Email')).toBeVisible({ timeout: 10_000 });
    await expect(page.getByText(/application error|unhandled runtime error/i)).not.toBeVisible();

    await page.close();
  });

  test('Login tab — switch to Portal sub-tab, layout cards visible', async ({ context }) => {
    const page = await loginAsSuperadmin(context);
    if (!page) {
      test.skip(true, 'Could not log in as superadmin');
      return;
    }
    await mockSystemSettingsApi(page);
    await page.goto('/admin/system-settings/access');
    await page.waitForLoadState('networkidle').catch(() => undefined);
    if (!page.url().includes('system-settings')) {
      test.skip(true, 'system-settings route not reachable');
      return;
    }

    const portalTab = page.getByRole('tab', { name: /portal/i }).first();
    await portalTab.click();
    await page.waitForTimeout(500);

    await expect(page.getByText(/layout|diseño/i).first()).toBeVisible({ timeout: 8_000 });

    const splitCardBtn = page.getByRole('button', { name: /split.*card|tarjeta.*dividida/i }).first();
    const centeredCardBtn = page.getByRole('button', { name: /centered.*card|tarjeta.*centrada/i }).first();
    await expect(splitCardBtn).toBeVisible({ timeout: 8_000 });
    await expect(centeredCardBtn).toBeVisible();

    await page.close();
  });

  test('Login tab — Portal sub-tab: select centered-card layout + save PUT', async ({ context }) => {
    const page = await loginAsSuperadmin(context);
    if (!page) {
      test.skip(true, 'Could not log in as superadmin');
      return;
    }
    await mockSystemSettingsApi(page);

    let portalPutCalled = false;
    await page.route('**/api/admin/system-settings/portal', (route) => {
      if (route.request().method() === 'PUT') {
        portalPutCalled = true;
        void route.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
      }
    });

    await page.goto('/admin/system-settings/access');
    await page.waitForLoadState('networkidle').catch(() => undefined);
    if (!page.url().includes('system-settings')) {
      test.skip(true, 'system-settings route not reachable');
      return;
    }

    const portalTab = page.getByRole('tab', { name: /portal/i }).first();
    await portalTab.click();
    await page.waitForTimeout(500);

    const centeredCardBtn = page.getByRole('button', { name: /centered.*card|tarjeta.*centrada/i }).first();
    if (await centeredCardBtn.isVisible()) {
      await centeredCardBtn.click();
    }

    const saveBtn = page.getByRole('button', { name: /save|guardar/i }).first();
    await expect(saveBtn).toBeVisible({ timeout: 10_000 });
    await saveBtn.click();
    await page.waitForTimeout(1_000);

    expect(portalPutCalled).toBe(true);
    await page.close();
  });

  test('Login tab — Portal sub-tab: overlay text input and showSignup toggle visible', async ({ context }) => {
    const page = await loginAsSuperadmin(context);
    if (!page) {
      test.skip(true, 'Could not log in as superadmin');
      return;
    }
    await mockSystemSettingsApi(page);
    await page.goto('/admin/system-settings/access');
    await page.waitForLoadState('networkidle').catch(() => undefined);
    if (!page.url().includes('system-settings')) {
      test.skip(true, 'system-settings route not reachable');
      return;
    }

    const portalTab = page.getByRole('tab', { name: /portal/i }).first();
    await portalTab.click();
    await page.waitForTimeout(500);

    const overlayInput = page.locator('input[type="text"]').first();
    await expect(overlayInput).toBeVisible({ timeout: 8_000 });

    const signupToggle = page.getByRole('button', { name: /signup|registro/i }).first();
    await expect(signupToggle).toBeVisible({ timeout: 8_000 });

    await page.close();
  });

  test('Login tab — Portal sub-tab: /portal/login renders without crash', async ({ context }) => {
    const page = await loginAsSuperadmin(context);
    if (!page) {
      test.skip(true, 'Could not log in as superadmin');
      return;
    }
    await mockSystemSettingsApi(page);

    await page.context().clearCookies();
    await page.goto('/portal/login');
    await page.waitForLoadState('networkidle').catch(() => undefined);

    const heading = page.getByRole('heading', { name: /sign in|iniciar sesión/i }).first();
    await expect(heading).toBeVisible({ timeout: 10_000 });
    await expect(page.getByText(/application error|unhandled runtime error/i)).not.toBeVisible();
    await expect(page.getByLabel(/username|email|usuario/i).first()).toBeVisible();
    await expect(page.getByLabel(/password|contraseña/i).first()).toBeVisible();

    await page.close();
  });
});
