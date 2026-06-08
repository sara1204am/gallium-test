/**
 * Form Engine — Export E2E tests (Playwright)
 *
 * Covers the ExportButton + ExportDialog flow on the Responses page.
 * All `/api/form-engine/*` calls are intercepted with `page.route()` so no
 * real DB, MinIO, or Redis is needed.
 *
 * Auth: runs in the `e2e` project with the pre-authenticated admin session
 * from `auth.setup.ts`.
 */

import { test, expect, type Page, type Route } from '@playwright/test';

// ─── Constants ───────────────────────────────────────────────────────────────

const FORM_ID = 'fd-test-1';
const RESPONSES_URL = `/admin/form-engine/workbench/${FORM_ID}/responses`;

const NOW = '2026-05-15T12:00:00.000Z';

// Minimal Form Engine project / workbench mocks (same shapes as form-engine.spec.ts)
const PROJECT = {
  id: 'proj-1',
  name: 'Gallium Forms',
  code: 'GA10',
  description: '',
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
  description: '',
  icon: 'users',
  color: '#2563eb',
  commonFields: [],
  createdAt: NOW,
  updatedAt: NOW,
};

// ─── Mock installer ──────────────────────────────────────────────────────────

/**
 * Registers a blanket route handler for all `/api/form-engine/**` paths.
 * Returns a counter for asserting that specific mutating requests fired.
 */
function installFormEngineMocks(
  page: Page,
  opts: {
    exportResult?: object;
    downloadResult?: object;
  } = {},
) {
  const calls = { export: 0, download: 0 };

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

    // Core project / workbench reads needed by the layout/shell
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
    if (path === '/api/form-engine/workbench-forms' && method === 'GET') {
      return json([]);
    }

    // Export trigger
    if (
      path.endsWith('/responses/export') &&
      method === 'POST'
    ) {
      calls.export += 1;
      return json(
        opts.exportResult ?? { sync: true, rowCount: 50 },
        202,
      );
    }

    // Download polling
    if (/\/export-jobs\/[^/]+\/download$/.test(path) && method === 'GET') {
      calls.download += 1;
      return json(
        opts.downloadResult ?? { downloadUrl: 'https://example.com/export.csv' },
      );
    }

    // Fallback — return empty 200 so the UI doesn't error on probe requests.
    return json({});
  });

  return calls;
}

// ─── Helper: navigate to the responses page ──────────────────────────────────

async function gotoResponses(page: Page) {
  await page.goto(RESPONSES_URL);
  // Wait for the Export button to appear (proves the page rendered)
  await expect(
    page.getByRole('button', { name: /export/i }),
  ).toBeVisible({ timeout: 12_000 });
}

// ─── Test: sync export (small form) ─────────────────────────────────────────

test.describe('Form Engine Export — sync path (<500 rows)', () => {
  test('clicking Download shows "Export ready" toast', async ({ page }) => {
    const calls = installFormEngineMocks(page, {
      exportResult: { sync: true, rowCount: 50 },
    });

    await gotoResponses(page);

    // Open the dialog
    await page.getByRole('button', { name: /export/i }).click();
    await expect(page.getByRole('dialog')).toBeVisible();

    // Click Download
    await page.getByRole('button', { name: /download/i }).click();

    // Toast confirms sync completion
    await expect(page.getByText(/export ready/i)).toBeVisible({ timeout: 8_000 });

    expect(calls.export).toBe(1);
    // No polling for sync
    expect(calls.download).toBe(0);
  });
});

// ─── Test: async export (large form) ─────────────────────────────────────────

test.describe('Form Engine Export — async path (≥500 rows)', () => {
  test('clicking Download shows "Export queued" toast and polls download URL', async ({
    page,
  }) => {
    const calls = installFormEngineMocks(page, {
      exportResult: { sync: false, jobId: 'job-1' },
      downloadResult: { downloadUrl: 'https://example.com/file.csv' },
    });

    await gotoResponses(page);

    await page.getByRole('button', { name: /export/i }).click();
    await expect(page.getByRole('dialog')).toBeVisible();

    await page.getByRole('button', { name: /download/i }).click();

    // First toast should be "queued"
    await expect(page.getByText(/export queued/i)).toBeVisible({ timeout: 8_000 });

    expect(calls.export).toBe(1);
    // Dialog closes after queuing; polling happens in the background.
    // The download endpoint is polled at least once.
    await expect.poll(() => calls.download, { timeout: 10_000 }).toBeGreaterThan(0);
  });
});

// ─── Test: export button disabled when offline ───────────────────────────────

test.describe('Form Engine Export — offline behavior', () => {
  test('export button is disabled when the browser is offline', async ({
    page,
    context,
  }) => {
    installFormEngineMocks(page);
    await gotoResponses(page);

    // Simulate going offline
    await context.setOffline(true);

    // The hook sets isOnline=false after the offline event fires.
    // Give React time to re-render.
    await page.waitForTimeout(500);

    const exportBtn = page.getByRole('button', { name: /export/i });
    await expect(exportBtn).toBeDisabled({ timeout: 5_000 });

    // Restore connectivity for any teardown that may need it.
    await context.setOffline(false);
  });
});
