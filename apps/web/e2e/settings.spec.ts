import { test, expect } from '@playwright/test';

// Covers the user-facing /settings/* module (profile, security, bug reports)
// and the topbar theme picker. Assertions are locale-agnostic (es is the
// default locale) and resilient to seed state. Auth comes from the shared
// admin storageState (see auth.setup.ts).

test.describe('Settings — Profile', () => {
  test('profile page renders the name, contact, password and email sections', async ({ page }) => {
    await page.goto('/settings/profile');
    await expect(page).toHaveURL(/\/settings\/profile/);

    // Name form: first + last name inputs.
    await expect(page.getByLabel(/first name|nombre/i).first()).toBeVisible();
    await expect(page.getByLabel(/last name|apellidos/i).first()).toBeVisible();

    // Contact form (newly wired): address / phone / birth date.
    await expect(page.getByLabel(/address|direcci/i).first()).toBeVisible();
    await expect(page.getByLabel(/phone|tel/i).first()).toBeVisible();

    // Read-only email block shows a verified / not-verified tag.
    await expect(page.getByText(/@/).first()).toBeVisible();
    await expect(page.getByText(/verified|verificado|not verified|sin verificar/i).first()).toBeVisible();
  });

  test('name save button is disabled until the form is dirty', async ({ page }) => {
    await page.goto('/settings/profile');
    const save = page.getByRole('button', { name: /save changes|guardar cambios/i }).first();
    await expect(save).toBeVisible();
    await expect(save).toBeDisabled();
    await page.getByLabel(/first name|nombre/i).first().fill('E2E Tester');
    await expect(save).toBeEnabled();
  });

  test('password checklist reacts to typing', async ({ page }) => {
    await page.goto('/settings/profile');
    const newPw = page.getByLabel(/^new password|nueva contraseña/i).first();
    if (await newPw.isVisible().catch(() => false)) {
      await newPw.fill('short');
      // At least one requirement row is shown.
      await expect(page.getByText(/at least 12|al menos 12/i).first()).toBeVisible();
    }
  });
});

test.describe('Settings — navigation', () => {
  test('left nav switches between sections', async ({ page }) => {
    await page.goto('/settings/profile');
    await page.getByRole('link', { name: /security|seguridad/i }).first().click();
    await expect(page).toHaveURL(/\/settings\/security/);
    await page.getByRole('link', { name: /bug reports|errores/i }).first().click();
    await expect(page).toHaveURL(/\/settings\/bug-reports/);
  });

  test('deprecated /settings/appearance shows the moved notice', async ({ page }) => {
    await page.goto('/settings/appearance');
    await expect(page.getByText(/has moved|se ha movido/i)).toBeVisible();
    await page.getByRole('link', { name: /profile|perfil/i }).first().click();
    await expect(page).toHaveURL(/\/settings\/profile/);
  });
});

test.describe('Settings — Security', () => {
  test('security page renders passkeys and recovery sections', async ({ page }) => {
    await page.goto('/settings/security');
    await expect(page).toHaveURL(/\/settings\/security/);
    await expect(page.getByText(/passkeys|llaves de acceso/i).first()).toBeVisible();
    await expect(page.getByText(/recovery codes|códigos de recuperación/i).first()).toBeVisible();
    // Add-passkey button present (may be disabled without WebAuthn).
    await expect(page.getByRole('button', { name: /add a passkey|añadir llave/i }).first()).toBeVisible();
  });
});

test.describe('Settings — Bug reports', () => {
  test('bug reports page renders a list or an empty state', async ({ page }) => {
    await page.goto('/settings/bug-reports');
    await expect(page).toHaveURL(/\/settings\/bug-reports/);
    const table = page.getByRole('table');
    const empty = page.getByText(/no reports yet|aún no hay informes/i);
    await expect(table.or(empty).first()).toBeVisible();
  });
});

test.describe('Settings — Topbar theme picker', () => {
  test('theme popover opens and the dark-mode toggle applies', async ({ page }) => {
    await page.goto('/settings/profile');
    await page.getByRole('button', { name: /theme|appearance|tema|apariencia/i }).first().click();
    const dark = page.getByRole('button', { name: /dark|oscuro/i }).first();
    if (await dark.isVisible().catch(() => false)) {
      await dark.click();
      await expect(page.locator('html')).toHaveAttribute('data-mode', 'dark');
    }
  });
});
