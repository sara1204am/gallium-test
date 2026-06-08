/**
 * Form Engine — Pivot Integration E2E tests (Playwright)
 *
 * Verifies that:
 *   1. The form data-source descriptor is available for the Report Designer:
 *      navigates to the workbench, mocks the data-source API, and confirms the
 *      PivotStatusBadge renders the correct status.
 *   2. PivotStatusBadge shows the correct text for each refreshStatus value
 *      (ok → "Fresh", pending → "Pending", refreshing → "Refreshing...",
 *       failed → "Failed") by mocking the data-source endpoint per state.
 *
 * Strategy: `page.route()` mocks `/api/form-engine/**` endpoints. No live DB
 * or worker required.
 *
 * Auth: all tests run in the `e2e` project which uses the pre-authenticated
 * admin session from `auth.setup.ts`.
 */

import { test, expect, type Page, type Route } from '@playwright/test';

// ─── Shared mock data ─────────────────────────────────────────────────────────

const NOW = '2026-05-27T10:00:00.000Z';
const FORM_ID = 'form-1';

const PROJECT = {
  id: 'proj-1',
  name: 'Gallium Forms',
  code: 'GA10',
  description: 'Gallium form authoring project',
  languages: ['en'],
  defaultLanguage: 'en',
  activeComponentId: 'cmp-1',
  createdAt: NOW,
  updatedAt: NOW,
};

const COMPONENT = {
  id: 'cmp-1',
  projectId: 'proj-1',
  name: 'Beneficiaries',
  description: 'Forms for beneficiary case management',
  icon: 'users',
  color: '#2563eb',
  commonFields: [],
  createdAt: NOW,
  updatedAt: NOW,
};

const FORM = {
  id: FORM_ID,
  projectId: 'proj-1',
  componentId: 'cmp-1',
  serviceId: null,
  formId: 'intake_form',
  title: 'Intake Form',
  titleI18n: null,
  uid: 'a1b2c3d4',
  fileName: 'intake.pdf',
  fileSize: 240_000,
  fileType: 'application/pdf',
  fileKey: 'form-engine/proj-1/intake.pdf',
  status: 'ready',
  serviceGroup: null,
  fields: [],
  schema: [],
  columns: [],
  choiceLists: {},
  choiceListMeta: {},
  detectedType: 'intake',
  detectedLanguages: ['en'],
  confidence: 0.95,
  fieldCount: 5,
  analyzeError: null,
  role: 'data-collection',
  pdfSettings: null,
  currentVersion: 1,
  reviewerApproved: false,
  reviewerApprovedAt: null,
  reviewerApprovedBy: null,
  note: null,
  softDelete: false,
  createdAt: NOW,
  updatedAt: 1748340000000,
};

/** A data-source descriptor with a given refreshStatus. */
function makeDataSource(refreshStatus: 'ok' | 'pending' | 'refreshing' | 'failed') {
  return {
    queryKey: 'form_pivot_intake',
    label: 'Form: Intake',
    source: 'view',
    viewName: 'fmpv_intake',
    columns: [
      { key: 'response_id', label: 'Response ID', type: 'uuid' },
      { key: 'nombre', label: 'nombre', type: 'string' },
    ],
    lastRefreshedAt: NOW,
    refreshStatus,
    error: refreshStatus === 'failed' ? 'Pivot rebuild failed: timeout' : null,
  };
}

// ─── Mock installer ───────────────────────────────────────────────────────────

/**
 * Install base form-engine mocks. If `dataSource` is provided, the
 * data-source endpoint returns it; otherwise it returns 404 (no pivot).
 */
function installMocks(
  page: Page,
  dataSource?: ReturnType<typeof makeDataSource> | null,
) {
  void page.route('**/api/form-engine/**', (route: Route) => {
    const url = new URL(route.request().url());
    const path = url.pathname;
    const method = route.request().method();

    const json = (body: unknown, status = 200) =>
      route.fulfill({
        status,
        contentType: 'application/json',
        body: JSON.stringify(body),
      });

    // ── reads ──
    if (path === '/api/form-engine/project' && method === 'GET') {
      return json({ project: PROJECT, components: [COMPONENT] });
    }
    if (path === '/api/form-engine/components' && method === 'GET') {
      return json([COMPONENT]);
    }
    if (/\/components\/[^/]+$/.test(path) && method === 'GET') {
      return json(COMPONENT);
    }
    if (path === '/api/form-engine/services' && method === 'GET') {
      return json([]);
    }
    if (path === '/api/form-engine/catalogs' && method === 'GET') {
      return json([]);
    }
    if (path === '/api/form-engine/workbench-forms' && method === 'GET') {
      return json([FORM]);
    }
    if (/\/workbench-forms\/[^/]+$/.test(path) && method === 'GET') {
      return json(FORM);
    }
    if (/\/workbench-forms\/[^/]+\/data-source$/.test(path) && method === 'GET') {
      if (dataSource) return json(dataSource);
      return json({ error: { code: 'pivot_not_available' } }, 404);
    }
    if (/\/workbench-forms\/[^/]+\/undo-status$/.test(path) && method === 'GET') {
      return json({ canUndo: false, canRedo: false });
    }
    if (/\/analytics\//.test(path) && method === 'GET') {
      return json({ formId: FORM_ID, totals: { all: 0, submitted: 0, drafts: 0 }, perField: [], numerics: [] });
    }

    return route.continue();
  });
}

// ─── Tests ────────────────────────────────────────────────────────────────────

test.describe('Form Engine — Pivot: form data source availability', () => {
  test('form data source is available for Report Designer', async ({ page }) => {
    const dataSource = makeDataSource('ok');
    installMocks(page, dataSource);

    // Navigate to the workbench and click the form to see the detail panel.
    await page.goto('/admin/form-engine/workbench');
    await expect(page.getByText('Intake Form')).toBeVisible({ timeout: 12_000 });

    // Click the form row to open the WorkbenchDetail panel.
    await page.getByText('Intake Form').first().click();

    // The PivotStatusBadge should render with "Fresh" (ok status).
    // The badge renders "Pivot Status: Fresh" via i18n keys.
    await expect(
      page.getByText(/fresh/i, { exact: false }),
    ).toBeVisible({ timeout: 8_000 });

    // The data source label "Form: Intake" confirms the descriptor was fetched.
    // (The badge tooltip or label may surface this; for now verify badge renders.)
    await expect(page.getByText(/pivot/i, { exact: false }).first()).toBeVisible();
  });
});

test.describe('Form Engine — Pivot: status badge states', () => {
  const STATUS_CASES: Array<{
    status: 'ok' | 'pending' | 'refreshing' | 'failed';
    expectedText: RegExp;
  }> = [
    { status: 'ok',         expectedText: /fresh/i },
    { status: 'pending',    expectedText: /pending/i },
    { status: 'refreshing', expectedText: /refreshing/i },
    { status: 'failed',     expectedText: /failed/i },
  ];

  for (const { status, expectedText } of STATUS_CASES) {
    test(`pivot status badge shows "${status}" state correctly`, async ({ page }) => {
      const dataSource = makeDataSource(status);
      installMocks(page, dataSource);

      await page.goto('/admin/form-engine/workbench');
      await expect(page.getByText('Intake Form')).toBeVisible({ timeout: 12_000 });

      // Click the form to open the detail panel with the PivotStatusBadge.
      await page.getByText('Intake Form').first().click();

      // Badge should show the correct status text.
      await expect(
        page.getByText(expectedText, { exact: false }),
      ).toBeVisible({ timeout: 8_000 });

      if (status === 'failed') {
        // For failed status, the tooltip/error text should be accessible.
        // Hover over the badge tag to trigger the tooltip.
        const badge = page.getByText(expectedText, { exact: false }).first();
        await badge.hover();
        // Tooltip content "Pivot rebuild failed: timeout" should appear.
        await expect(
          page.getByText(/pivot rebuild failed/i, { exact: false }),
        ).toBeVisible({ timeout: 4_000 });
      }
    });
  }
});
