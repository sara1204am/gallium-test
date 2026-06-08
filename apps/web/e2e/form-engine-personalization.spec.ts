/**
 * Form Engine — Profile Configs E2E tests (Playwright)
 *
 * Tests the Profiles tab in the Form Engine editor, which lets admins create
 * per-user / per-role / per-office field visibility overrides for a form.
 *
 * Strategy: every API call is mocked via `page.route()` — deterministic, no
 * live DB. The editor is reached at `/admin/form-engine/editor/[formUid]`.
 *
 * Auth: tests run in the `e2e` project with the pre-authenticated admin session
 * from `auth.setup.ts`.
 */

import { test, expect, type Page, type Route } from '@playwright/test';

// ─── Shared fixtures ──────────────────────────────────────────────────────────

const NOW = '2026-05-15T12:00:00.000Z';
const TEST_FORM_UID = 'a1b2c3d4';
const TEST_FORM_ID = 'wf-1';
const EDITOR_URL = `/admin/form-engine/editor/${TEST_FORM_UID}`;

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

const PROJECT = {
  id: 'proj-1',
  name: 'Gallium Forms',
  code: 'GA10',
  description: 'Test project',
  languages: ['en'],
  defaultLanguage: 'en',
  activeComponentId: 'cmp-1',
  createdAt: NOW,
  updatedAt: NOW,
};

const BASE_FORM = {
  id: TEST_FORM_ID,
  projectId: 'proj-1',
  componentId: 'cmp-1',
  serviceId: null,
  formId: 'intake_form',
  title: 'Intake Form',
  titleI18n: null,
  uid: TEST_FORM_UID,
  fileName: 'intake.pdf',
  fileSize: 240_000,
  fileType: 'application/pdf',
  fileKey: 'form-engine/proj-1/intake.pdf',
  status: 'approved',
  serviceGroup: null,
  fields: [],
  choiceLists: {},
  choiceListMeta: {},
  detectedType: 'intake',
  detectedLanguages: ['en'],
  confidence: 0.97,
  analyzeError: null,
  schema: [
    { type: 'text', key: 'full_name', label: 'Full Name' },
    { type: 'date', key: 'dob', label: 'Date of Birth' },
  ],
  columns: [],
  role: 'data-collection',
  currentVersion: 3,
  reviewerApproved: true,
  reviewerApprovedAt: NOW,
  reviewerApprovedBy: 'admin',
  note: null,
  fieldCount: 2,
  createdAt: NOW,
  updatedAt: NOW,
};

const CFG_ROLE: ProfileConfig = {
  id: 'cfg-1',
  scopeType: 'role',
  scopeId: 'editor',
  priority: 50,
  fieldOverrides: {},
  sectionOverrides: {},
};

const CFG_USER: ProfileConfig = {
  id: 'cfg-2',
  scopeType: 'user',
  scopeId: 'user-42',
  priority: 100,
  fieldOverrides: { full_name: { visible: false } },
  sectionOverrides: {},
};

interface ProfileConfig {
  id: string;
  scopeType: 'user' | 'role' | 'office';
  scopeId: string;
  priority: number;
  fieldOverrides: Record<string, unknown>;
  sectionOverrides: Record<string, unknown>;
}

// ─── Mock helpers ─────────────────────────────────────────────────────────────

type JsonFulfill = (body: unknown, status?: number) => Promise<void>;

function makeJson(route: Route): JsonFulfill {
  return (body: unknown, status = 200) =>
    route.fulfill({
      status,
      contentType: 'application/json',
      body: JSON.stringify(body),
    });
}

/**
 * Install base form-engine mocks (project, component, form list, form detail,
 * undo-status, versions). The `profileConfigs` array controls the GET response
 * for profile-configs on this form.
 */
function installEditorMocks(
  page: Page,
  options: {
    profileConfigs?: ProfileConfig[];
    onPostProfileConfig?: (body: unknown) => ProfileConfig;
    onDeleteProfileConfig?: (cfgId: string) => void;
  } = {},
) {
  const {
    profileConfigs = [],
    onPostProfileConfig,
    onDeleteProfileConfig,
  } = options;

  void page.route('**/api/form-engine/**', async (route: Route) => {
    const url = new URL(route.request().url());
    const path = url.pathname;
    const method = route.request().method();
    const json = makeJson(route);

    // ── Project / component reads ──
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

    // ── Form reads ──
    if (path === '/api/form-engine/workbench-forms' && method === 'GET') {
      return json([BASE_FORM]);
    }
    if (/\/workbench-forms\/[^/]+$/.test(path) && method === 'GET') {
      return json(BASE_FORM);
    }

    // ── Undo / versions ──
    if (/\/undo-status$/.test(path) && method === 'GET') {
      return json({ canUndo: false, canRedo: false });
    }
    if (/\/versions$/.test(path) && method === 'GET') {
      return json([]);
    }

    // ── Profile configs ──
    const profileBase = `/api/form-engine/workbench-forms/${TEST_FORM_ID}/profile-configs`;

    if (path === profileBase && method === 'GET') {
      return json({ configs: profileConfigs });
    }

    if (path === profileBase && method === 'POST') {
      const body = (await route.request().postDataJSON()) as unknown;
      const saved = onPostProfileConfig
        ? onPostProfileConfig(body)
        : ({
            id: 'cfg-new',
            scopeType: (body as { scopeType: string }).scopeType,
            scopeId: (body as { scopeId: string }).scopeId,
            priority: (body as { priority: number }).priority ?? 50,
            fieldOverrides: {},
            sectionOverrides: {},
          } as ProfileConfig);
      return json(saved, 201);
    }

    const cfgDetailMatch = path.match(
      new RegExp(`^${profileBase.replace(/\//g, '\\/')}\\/([^/]+)$`),
    );
    if (cfgDetailMatch) {
      const cfgId = cfgDetailMatch[1];
      if (method === 'PUT') {
        const body = (await route.request().postDataJSON()) as unknown;
        const existing = profileConfigs.find((c) => c.id === cfgId);
        return json({ config: { ...existing, ...(body as object) } });
      }
      if (method === 'DELETE') {
        onDeleteProfileConfig?.(cfgId);
        return json({ success: true });
      }
    }

    // Default catch-all
    return json({});
  });
}

// ─── Tests ────────────────────────────────────────────────────────────────────

test.describe('Form Engine — Profile Configs', () => {
  test('admin creates a role-based profile config', async ({ page }) => {
    installEditorMocks(page, {
      profileConfigs: [],
      onPostProfileConfig: () => ({
        id: 'cfg-1',
        scopeType: 'role',
        scopeId: 'editor',
        priority: 50,
        fieldOverrides: {},
        sectionOverrides: {},
      }),
    });

    await page.goto(EDITOR_URL);

    // Open the Profiles drawer via the toolbar button.
    const profilesBtn = page.getByRole('button', { name: /profiles/i });
    await expect(profilesBtn).toBeVisible({ timeout: 15_000 });
    await profilesBtn.click();

    // The Profiles drawer should appear with an empty state.
    await expect(page.getByText('Profile Configurations')).toBeVisible();
    // No rows visible yet.
    await expect(page.getByRole('row')).toHaveCount(1); // header row only

    // Click "Add Profile".
    await page.getByRole('button', { name: /add profile/i }).click();

    // Dialog appears.
    await expect(page.getByRole('dialog')).toBeVisible();

    // Select scope type "role".
    const scopeDropdown = page.locator('#pcfg-scope-type');
    await scopeDropdown.click();
    await page.getByText('role', { exact: false }).last().click();

    // Fill scopeId.
    await page.locator('#pcfg-scope-id').fill('editor');

    // Priority should have defaulted to 50 for role scope.
    await expect(page.locator('#pcfg-priority')).toHaveValue('50');

    // Save.
    await page.getByRole('button', { name: /save profile/i }).click();

    // Dialog closes and the new config appears in the table.
    await expect(page.getByRole('dialog')).not.toBeVisible({ timeout: 5_000 });
    await expect(page.getByText('editor')).toBeVisible();
    await expect(page.getByText('role')).toBeVisible();
  });

  test('user sees profile configs in the list', async ({ page }) => {
    installEditorMocks(page, {
      profileConfigs: [CFG_ROLE, CFG_USER],
    });

    await page.goto(EDITOR_URL);

    const profilesBtn = page.getByRole('button', { name: /profiles/i });
    await expect(profilesBtn).toBeVisible({ timeout: 15_000 });
    await profilesBtn.click();

    await expect(page.getByText('Profile Configurations')).toBeVisible();

    // Both rows should appear (plus header = 3 rows total).
    const rows = page.getByRole('row');
    await expect(rows).toHaveCount(3);

    // Check scopeId values are visible.
    await expect(page.getByText('editor')).toBeVisible();
    await expect(page.getByText('user-42')).toBeVisible();
  });

  test('admin can delete a profile config', async ({ page }) => {
    let deleteCalledFor: string | null = null;

    installEditorMocks(page, {
      profileConfigs: [CFG_ROLE],
      onDeleteProfileConfig: (cfgId) => {
        deleteCalledFor = cfgId;
      },
    });

    await page.goto(EDITOR_URL);

    const profilesBtn = page.getByRole('button', { name: /profiles/i });
    await expect(profilesBtn).toBeVisible({ timeout: 15_000 });
    await profilesBtn.click();

    await expect(page.getByText('editor')).toBeVisible();

    // Click the delete button on the first row.
    await page.getByRole('button', { name: /delete/i }).first().click();

    // ConfirmDialog appears.
    const confirmDialog = page.getByRole('dialog');
    await expect(confirmDialog).toBeVisible();
    await expect(confirmDialog).toContainText('Are you sure');

    // Click the accept button in the confirm dialog.
    await page.getByRole('button', { name: /yes/i }).click();

    // Row is removed.
    await expect(page.getByText('editor')).not.toBeVisible({ timeout: 5_000 });
    expect(deleteCalledFor).toBe('cfg-1');
  });
});
