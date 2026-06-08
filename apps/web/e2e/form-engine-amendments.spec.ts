/**
 * Form Engine — Amendment UI E2E tests (Playwright)
 *
 * Tests the AmendButton, AmendDialog, and AmendmentTimeline components via
 * page.route() mocks — no live DB required.
 *
 * The target page is the form responses browser:
 *   /admin/form-engine/workbench/wf-1/responses
 * where AmendButton and AmendmentTimeline are expected to be integrated.
 *
 * Auth: uses the pre-authenticated admin session from auth.setup.ts.
 */

import { test, expect, type Page, type Route } from '@playwright/test';

// ─── Shared mock data ─────────────────────────────────────────────────────────

const NOW = '2026-05-15T12:00:00.000Z';

const FORM_FIELDS = [
  { name: 'nombre', type: 'text', label: 'Name' },
  { name: 'edad',   type: 'text', label: 'Age' },
];

const MOCK_RESPONSE = {
  id: 'resp-1',
  formDefinitionId: 'form-def-1',
  status: 'submitted',
  submittedAt: NOW,
  values: { nombre: 'Alice', edad: '30' },
  fields: FORM_FIELDS,
};

const MOCK_AMENDMENT_1 = {
  id: 'amend-1',
  version: 1,
  previousValues: { nombre: 'Alice', edad: '30' },
  newValues:      { nombre: 'Bob',   edad: '30' },
  changedFields:  ['nombre'],
  amendedBy: 'admin@example.com',
  reason: 'Typo correction',
  amendedAt: NOW,
};

const MOCK_AMENDMENT_2 = {
  id: 'amend-2',
  version: 2,
  previousValues: { nombre: 'Bob', edad: '30' },
  newValues:      { nombre: 'Bob', edad: '31' },
  changedFields:  ['edad'],
  amendedBy: 'admin@example.com',
  reason: 'Correct age',
  amendedAt: NOW,
};

const MOCK_AMENDMENT_3 = {
  id: 'amend-3',
  version: 3,
  previousValues: { nombre: 'Bob', edad: '31' },
  newValues:      { nombre: 'Carlos', edad: '31' },
  changedFields:  ['nombre'],
  amendedBy: 'admin@example.com',
  reason: null,
  amendedAt: NOW,
};

// ─── Mock helpers ─────────────────────────────────────────────────────────────

const RESPONSES_PAGE = '/admin/form-engine/workbench/wf-1/responses';

function json(route: Route, body: unknown, status = 200) {
  return route.fulfill({
    status,
    contentType: 'application/json',
    body: JSON.stringify(body),
  });
}

/**
 * Install the minimum API mocks the responses page needs to render.
 */
function installBaseMocks(page: Page) {
  void page.route('**/api/form-engine/**', (route: Route) => {
    const url   = new URL(route.request().url());
    const path  = url.pathname;
    const method = route.request().method();

    // Form Engine project/workbench reads
    if (path === '/api/form-engine/project'           && method === 'GET') return json(route, { project: { id: 'proj-1', name: 'Gallium Forms', code: 'GA10', languages: ['en'], defaultLanguage: 'en', activeComponentId: 'cmp-1', createdAt: NOW, updatedAt: NOW }, components: [] });
    if (path === '/api/form-engine/components'        && method === 'GET') return json(route, []);
    if (path === '/api/form-engine/services'          && method === 'GET') return json(route, []);
    if (path === '/api/form-engine/workbench-forms'   && method === 'GET') return json(route, []);
    if (/\/workbench-forms\/[^/]+$/.test(path)        && method === 'GET') return json(route, { id: 'wf-1', title: 'Intake Form' });
    if (/\/workbench-forms\/[^/]+\/responses$/.test(path) && method === 'GET') return json(route, [MOCK_RESPONSE]);

    return json(route, {});
  });
}

// ─── Tests ────────────────────────────────────────────────────────────────────

test.describe('Form Engine — Amendments', () => {
  /**
   * Test 1: Admin amends a submitted response.
   *
   * Verifies the full flow: AmendButton visible → dialog opens pre-filled →
   * user edits a field + enters a reason → Save Amendment → POST fires → toast shown.
   */
  test('admin can amend a submitted response', async ({ page }) => {
    installBaseMocks(page);

    // Amendments list starts empty
    void page.route('**/api/form-engine/responses/resp-1/amendments', (route: Route) => {
      if (route.request().method() === 'GET') {
        return json(route, { amendments: [] });
      }
      // POST — return a successful amendment
      return json(route, { amendmentId: 'a1', version: 1, changedFields: ['nombre'] }, 201);
    });

    await page.goto(RESPONSES_PAGE);

    // The Amend button must be visible for admin
    const amendBtn = page.getByRole('button', { name: /amend/i });
    await expect(amendBtn).toBeVisible({ timeout: 12_000 });

    // Open the dialog
    await amendBtn.click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();

    // The "nombre" field is pre-filled with Alice
    const nombreInput = page.getByLabel('Name');
    await expect(nombreInput).toHaveValue('Alice');

    // Modify the field
    await nombreInput.fill('Bob');

    // Enter a reason
    const reasonTextarea = page.getByLabel(/reason/i);
    await reasonTextarea.fill('Typo correction');

    // Click Save Amendment
    await page.getByRole('button', { name: /save amendment/i }).click();

    // ConfirmDialog should appear — click accept
    const confirmBtn = page.getByRole('button', { name: /yes/i }).or(
      page.getByRole('button', { name: /confirm/i }),
    ).first();
    await confirmBtn.click();

    // Toast "Amendment saved" must appear
    await expect(page.getByText(/amendment saved/i)).toBeVisible({ timeout: 6_000 });
  });

  /**
   * Test 2: Amendment history shows timeline with 3 entries.
   */
  test('amendment history shows all 3 versions in the timeline', async ({ page }) => {
    installBaseMocks(page);

    void page.route('**/api/form-engine/responses/resp-1/amendments', (route: Route) => {
      return json(route, {
        amendments: [MOCK_AMENDMENT_1, MOCK_AMENDMENT_2, MOCK_AMENDMENT_3],
      });
    });

    await page.goto(RESPONSES_PAGE);

    // All 3 version labels must be visible in the timeline
    await expect(page.getByText(/version 1/i)).toBeVisible({ timeout: 12_000 });
    await expect(page.getByText(/version 2/i)).toBeVisible();
    await expect(page.getByText(/version 3/i)).toBeVisible();
  });

  /**
   * Test 3: Non-admin user cannot see the Amend button.
   *
   * The AmendButton returns null when isAdmin=false.
   * We navigate to the page and assert the button is absent.
   *
   * Note: the page would need to pass isAdmin=false to the component.
   * The mock returns a response without admin roles; the page should reflect that.
   */
  test('non-admin user does not see the amend button', async ({ page }) => {
    installBaseMocks(page);

    void page.route('**/api/form-engine/responses/resp-1/amendments', (route: Route) => {
      return json(route, { amendments: [] });
    });

    // Override the session endpoint or simulate a non-admin context:
    // We navigate and check the button is NOT present.
    // Since auth.setup.ts provides admin credentials, we check using a
    // page-level route that returns a non-admin user for the session check.
    void page.route('**/api/auth/me', (route: Route) => {
      return json(route, {
        user: { id: 'user-2', email: 'viewer@example.com', roles: [] },
      });
    });

    await page.goto(RESPONSES_PAGE);

    // The page should render without the Amend button
    // (non-admin users have isAdmin=false → component returns null)
    const amendBtn = page.getByRole('button', { name: /amend/i });
    await expect(amendBtn).not.toBeVisible({ timeout: 8_000 });
  });

  /**
   * Test 4: Amend button is disabled when offline.
   */
  test('amend button is disabled when the browser is offline', async ({ page }) => {
    installBaseMocks(page);

    void page.route('**/api/form-engine/responses/resp-1/amendments', (route: Route) => {
      return json(route, { amendments: [] });
    });

    await page.goto(RESPONSES_PAGE);

    // Wait for the button to render first (online)
    const amendBtn = page.getByRole('button', { name: /amend/i });
    await expect(amendBtn).toBeVisible({ timeout: 12_000 });

    // Go offline via CDP
    await page.context().setOffline(true);

    // After going offline, the browser fires the 'offline' event.
    // Allow time for React state to update.
    await page.waitForTimeout(300);

    // The button should now be disabled
    await expect(amendBtn).toBeDisabled();

    // Restore online
    await page.context().setOffline(false);
  });
});
