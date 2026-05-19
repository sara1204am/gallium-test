/**
 * Form Engine — E2E tests (Playwright)
 *
 * Satisfies FORM_ENGINE_INTEGRATION_PLAN.md §13.5 — "≥1 Playwright E2E
 * covering the upload→publish flow" — and exercises §13.2's acceptance path:
 * a user can upload a document → AI-analyze it → open the visual editor →
 * manage a catalog → publish the package to the runtime.
 *
 * Strategy: every `/api/form-engine/*` Route Handler is mocked via
 * `page.route()` (the same approach as `report-designer.spec.ts`), so the
 * flow is deterministic and needs no live DB / MinIO / worker. The mocks
 * return contract-shaped payloads (`@ga10/shared` types). The AI document
 * ingest is mocked at the `POST /ai/analyze` boundary — no Anthropic call.
 *
 * Auth: all tests run in the `e2e` project, which uses the pre-authenticated
 * admin session from `auth.setup.ts` (the Form Engine layout redirects
 * unauthenticated visitors to /login).
 */

import { test, expect, type Page, type Route } from '@playwright/test';

// ─── Contract-shaped mock data ───────────────────────────────────────────────

const NOW = '2026-05-15T12:00:00.000Z';

const COMPONENT = {
  id: 'cmp-1',
  projectId: 'proj-1',
  name: 'Beneficiaries',
  description: 'Forms for beneficiary case management',
  icon: 'users',
  color: '#2563eb',
  commonFields: [{ type: 'text', key: 'case_id', label: 'cf.case_id' }],
  createdAt: NOW,
  updatedAt: NOW,
};

const PROJECT = {
  id: 'proj-1',
  name: 'Gallium Forms',
  code: 'GA10',
  description: 'Gallium form authoring project',
  languages: ['en', 'fr', 'es'],
  defaultLanguage: 'en',
  activeComponentId: 'cmp-1',
  createdAt: NOW,
  updatedAt: NOW,
};

const SERVICE = {
  id: 'svc-1',
  projectId: 'proj-1',
  componentId: 'cmp-1',
  name: 'Intake & Referral',
  description: 'Initial intake forms',
  sharedFields: [],
  isDefault: false,
  color: '#16a34a',
  icon: null,
  tabLabel: null,
  nameI18n: null,
  tabLabelI18n: null,
  descriptionI18n: null,
  formIds: ['wf-1'],
  createdAt: NOW,
  updatedAt: NOW,
};

/** A form mid-ingest (status `uploaded`) — the analyze trigger is active. */
const UPLOADED_FORM = {
  id: 'wf-1',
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
  status: 'uploaded',
  serviceGroup: null,
  fields: [],
  choiceLists: {},
  choiceListMeta: {},
  detectedType: null,
  detectedLanguages: [],
  confidence: null,
  analyzeError: null,
  schema: null,
  role: 'data-collection',
  currentVersion: 1,
  reviewerApproved: false,
  reviewerApprovedAt: null,
  reviewerApprovedBy: null,
  note: null,
  createdAt: NOW,
  updatedAt: NOW,
};

const CATALOG = {
  id: 'cat-1',
  projectId: 'proj-1',
  componentId: 'cmp-1',
  code: 'countries',
  name: 'Countries',
  title: 'Countries',
  description: 'ISO country list',
  note: null,
  uid: 'cccc1111',
  editable: true,
  options: [{ uid: 'opt1', value: 'sy', label: { en: 'Syria' }, order: 0 }],
  createdAt: NOW,
  updatedAt: NOW,
};

const PUBLISH_RESULT = {
  packageVersion: '0.4.2',
  formsApplied: 3,
  servicesApplied: 1,
  catalogsApplied: 2,
  renames: [],
  translationsWritten: 47,
  expressionIssues: [],
};

// ─── Mock installer ──────────────────────────────────────────────────────────

interface CallCounts {
  files: number;
  createForm: number;
  analyze: number;
  publish: number;
}

/**
 * Install one route handler for every `/api/form-engine/*` endpoint the UI
 * touches. Returns a live counter so tests can assert which mutating calls
 * actually fired.
 */
function installFormEngineMocks(page: Page): CallCounts {
  const calls: CallCounts = { files: 0, createForm: 0, analyze: 0, publish: 0 };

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
      return json([SERVICE]);
    }
    if (path === '/api/form-engine/catalogs' && method === 'GET') {
      return json([CATALOG]);
    }
    if (path === '/api/form-engine/workbench-forms' && method === 'GET') {
      return json([UPLOADED_FORM]);
    }
    if (/\/workbench-forms\/[^/]+$/.test(path) && method === 'GET') {
      return json(UPLOADED_FORM);
    }

    // ── mutations (the upload → publish path) ──
    if (path === '/api/form-engine/files' && method === 'POST') {
      calls.files += 1;
      return json({
        key: 'form-engine/proj-1/intake.pdf',
        name: 'intake.pdf',
        size: 2048,
        mime: 'application/pdf',
        etag: 'etag-1',
      });
    }
    if (path === '/api/form-engine/workbench-forms' && method === 'POST') {
      calls.createForm += 1;
      return json({ id: 'wf-new', uid: 'aabbccdd' }, 201);
    }
    if (path === '/api/form-engine/ai/analyze' && method === 'POST') {
      calls.analyze += 1;
      return json({ jobId: 'job-1', workbenchFormId: 'wf-new' });
    }
    if (path === '/api/form-engine/publish' && method === 'POST') {
      calls.publish += 1;
      return json(PUBLISH_RESULT);
    }

    // Anything else the screen probes — empty 200 keeps the UI from erroring.
    return json({});
  });

  return calls;
}

/** The Form Engine layout renders this <h1> on every section route. */
async function expectFormEngineShell(page: Page) {
  await expect(
    page.getByRole('heading', { name: 'Form Engine', level: 1 }),
  ).toBeVisible({ timeout: 12_000 });
}

// ─── Workbench ───────────────────────────────────────────────────────────────

test.describe('Form Engine — Workbench', () => {
  test('workbench route renders the form list', async ({ page }) => {
    installFormEngineMocks(page);
    await page.goto('/admin/form-engine/workbench');

    await expectFormEngineShell(page);
    await expect(page.getByTestId('fe-workbench')).toBeVisible();
    await expect(page.getByText('Intake Form')).toBeVisible();
  });

  test('the upload panel opens and accepts a document', async ({ page }) => {
    const calls = installFormEngineMocks(page);
    await page.goto('/admin/form-engine/workbench');
    await expectFormEngineShell(page);

    await page.getByRole('button', { name: /upload documents/i }).click();
    await expect(page.getByTestId('fe-source-upload')).toBeVisible();

    // Feed a PDF straight into the hidden file input (no fixture file needed).
    await page.locator('input[type="file"]').setInputFiles({
      name: 'intake.pdf',
      mimeType: 'application/pdf',
      buffer: Buffer.from('%PDF-1.4\n% Form Engine E2E fixture\n'),
    });

    // The queued file appears; "Upload all" streams it to the (mocked) API.
    await expect(page.getByText('intake.pdf')).toBeVisible();
    await page.getByRole('button', { name: /upload all/i }).click();

    await expect(page.getByTestId('fe-upload-status')).toHaveAttribute(
      'data-status',
      'done',
      { timeout: 8_000 },
    );
    expect(calls.files).toBe(1);
    expect(calls.createForm).toBe(1);
  });
});

// ─── Ingest (AI analyze) ─────────────────────────────────────────────────────

test.describe('Form Engine — AI ingest', () => {
  test('selecting an uploaded form exposes the AI analyze trigger', async ({
    page,
  }) => {
    const calls = installFormEngineMocks(page);
    await page.goto('/admin/form-engine/workbench');
    await expectFormEngineShell(page);

    // Select the form from the master list to reveal the detail pane.
    await page.getByTestId('fe-workbench-form-list').getByText('Intake Form').click();
    await expect(page.getByTestId('fe-workbench-detail')).toBeVisible();
    await expect(page.getByTestId('fe-analyze-trigger')).toBeVisible();

    // Triggering analysis enqueues the (mocked) worker job — no Anthropic call.
    await page.getByRole('button', { name: /analyze with ai/i }).click();
    await expect.poll(() => calls.analyze, { timeout: 8_000 }).toBe(1);
  });
});

// ─── Editor & catalogs ───────────────────────────────────────────────────────

test.describe('Form Engine — Editor & catalogs', () => {
  test('the visual editor route loads for a form', async ({ page }) => {
    installFormEngineMocks(page);
    await page.goto(`/admin/form-engine/editor/${UPLOADED_FORM.uid}`);
    // The shell proves the route resolved (no 404); deeper editor assertions
    // belong to the editor's own component tests.
    await expectFormEngineShell(page);
  });

  test('the catalogs route renders the catalog list', async ({ page }) => {
    installFormEngineMocks(page);
    await page.goto('/admin/form-engine/catalogs');
    await expectFormEngineShell(page);
    await expect(page.getByText('Countries').first()).toBeVisible({
      timeout: 8_000,
    });
  });
});

// ─── Publish (§13.5 core) ────────────────────────────────────────────────────

test.describe('Form Engine — Publish', () => {
  test('the dashboard exposes the publish panel', async ({ page }) => {
    installFormEngineMocks(page);
    await page.goto('/admin/form-engine');
    await expectFormEngineShell(page);
    await expect(page.getByTestId('fe-publish-panel')).toBeVisible();
  });

  test('publishing asks for confirmation, then applies the package', async ({
    page,
  }) => {
    const calls = installFormEngineMocks(page);
    await page.goto('/admin/form-engine');
    await expectFormEngineShell(page);

    const panel = page.getByTestId('fe-publish-panel');
    await panel.getByRole('button', { name: 'Publish to runtime' }).click();

    // Consequential action — a confirm step gates the publish call.
    await expect(page.getByTestId('fe-publish-confirm')).toBeVisible();
    expect(calls.publish).toBe(0);

    await panel.getByRole('button', { name: 'Confirm publish' }).click();

    // The result summary proves the package was applied to the runtime.
    await expect(page.getByTestId('fe-publish-result')).toBeVisible({
      timeout: 8_000,
    });
    await expect(page.getByText('Published successfully')).toBeVisible();
    await expect(page.getByText(/0\.4\.2/)).toBeVisible();
    expect(calls.publish).toBe(1);
  });

  test('cancelling the confirm step does not publish', async ({ page }) => {
    const calls = installFormEngineMocks(page);
    await page.goto('/admin/form-engine');
    await expectFormEngineShell(page);

    const panel = page.getByTestId('fe-publish-panel');
    await panel.getByRole('button', { name: 'Publish to runtime' }).click();
    await expect(page.getByTestId('fe-publish-confirm')).toBeVisible();

    await panel.getByRole('button', { name: 'Cancel' }).click();
    await expect(page.getByTestId('fe-publish-confirm')).not.toBeVisible();
    expect(calls.publish).toBe(0);
  });
});

// ─── Full upload → publish flow (§13.5 headline) ─────────────────────────────

test.describe('Form Engine — upload → publish flow', () => {
  test('a document can be uploaded, analyzed and the project published', async ({
    page,
  }) => {
    const calls = installFormEngineMocks(page);

    // 1. Upload a source document.
    await page.goto('/admin/form-engine/workbench');
    await expectFormEngineShell(page);
    await page.getByRole('button', { name: /upload documents/i }).click();
    await page.locator('input[type="file"]').setInputFiles({
      name: 'intake.pdf',
      mimeType: 'application/pdf',
      buffer: Buffer.from('%PDF-1.4\n% Form Engine E2E fixture\n'),
    });
    await page.getByRole('button', { name: /upload all/i }).click();
    await expect(page.getByTestId('fe-upload-status')).toHaveAttribute(
      'data-status',
      'done',
      { timeout: 8_000 },
    );

    // 2. Trigger AI ingest on a form.
    await page.getByTestId('fe-workbench-form-list').getByText('Intake Form').click();
    await page.getByRole('button', { name: /analyze with ai/i }).click();
    await expect.poll(() => calls.analyze, { timeout: 8_000 }).toBe(1);

    // 3. Publish the package to the runtime from the dashboard.
    await page.goto('/admin/form-engine');
    await expectFormEngineShell(page);
    const panel = page.getByTestId('fe-publish-panel');
    await panel.getByRole('button', { name: 'Publish to runtime' }).click();
    await panel.getByRole('button', { name: 'Confirm publish' }).click();
    await expect(page.getByTestId('fe-publish-result')).toBeVisible({
      timeout: 8_000,
    });

    expect(calls.files).toBe(1);
    expect(calls.createForm).toBe(1);
    expect(calls.analyze).toBe(1);
    expect(calls.publish).toBe(1);
  });
});
