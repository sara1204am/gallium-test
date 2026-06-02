import { test, expect, type Page } from '@playwright/test';

// E2E suite for the refactored Offices module (Tree / Form / Map / Detail / Trash).
//
// Ported and ADAPTED from offices-spec.md §18. Adaptations vs. the prototype:
//  - Route is `/admin/offices` (not `/offices`).
//  - Auth is real: the `e2e` Playwright project injects the admin storageState
//    produced by `auth.setup.ts` (admin@ga10.local), so tests just `page.goto`.
//  - "Add office" is a Link to the full-page form at `/admin/offices/new`
//    (FormPageShell + <OfficeForm/>), NOT an inline dialog. The Create button
//    reads "Create office"; on success it navigates back to the list.
//  - Toasts use the shared PrimeReact <Toast position="bottom-right"/> from
//    ToastContext (class `.p-toast`).
//  - Trash markup uses `.trash-table-wrap` / `.trash-row` (no `.trash-table`).
//
// Tests are resilient: no hard-coded counts that depend on volatile data, and
// data-dependent steps (context menu on a row, etc.) guard on visibility.
//
// Seeded offices the admin can always see: HQ, NORTH, SOUTH.

const TREE_READY = '.tree-body';

/** Navigate to the offices tree and wait for the tree body + a row to render. */
async function gotoTree(page: Page) {
  await page.goto('/admin/offices');
  await expect(page).toHaveURL(/\/admin\/offices/);
  await page.waitForSelector(TREE_READY, { timeout: 15_000 });
  // Wait until the loading skeleton clears and at least one real row appears.
  await expect(page.locator('.tree-row').first()).toBeVisible({ timeout: 15_000 });
}

// ─────────────────────────────────────────────────────────────────────────────
// Suite: Tree View
// ─────────────────────────────────────────────────────────────────────────────

test.describe('Offices — Tree View', () => {
  test.beforeEach(async ({ page }) => {
    await gotoTree(page);
  });

  test('TC-F01: loads the office hierarchy with root rows + badges', async ({ page }) => {
    // No skeleton rows lingering inside the tree body.
    await expect(page.locator('.tree-body .p-skeleton')).toHaveCount(0, { timeout: 10_000 });

    // At least one root row visible.
    const rootRows = page.locator('.tree-row--root');
    expect(await rootRows.count()).toBeGreaterThan(0);

    // The first root row shows a CodeBadge (every office has a code).
    await expect(rootRows.first().locator('.tr-name')).toBeVisible();
  });

  test('TC-F02: expand / collapse a node via .tr-toggle', async ({ page }) => {
    // Find the first row that actually has a visible toggle (i.e. has children).
    const toggles = page.locator('.tr-toggle:visible');
    const count = await toggles.count();
    test.skip(count === 0, 'No expandable nodes in the seeded tree');

    // The tree renders fully expanded on entry, so children are visible. Clicking
    // the first toggle collapses that subtree (fewer rendered child containers);
    // clicking again re-expands it (count restored).
    const childContainers = page.locator('.tree-children');
    const initial = await childContainers.count();
    expect(initial).toBeGreaterThan(0);

    const toggle = toggles.first();
    await toggle.click();
    await expect.poll(() => childContainers.count()).toBeLessThan(initial);

    await toggle.click();
    await expect.poll(() => childContainers.count()).toBe(initial);
  });

  test('TC-F03: Expand all / Collapse all buttons', async ({ page }) => {
    const hasExpandable = (await page.locator('.tr-toggle:visible').count()) > 0;
    test.skip(!hasExpandable, 'No expandable nodes in the seeded tree');

    // Scope to the toolbar control buttons (a row toggle also carries an
    // aria-label of "Expand"/"Collapse", which would collide in strict mode).
    await page.locator('.tree-ctrl-btn', { hasText: /expand/i }).click();
    await expect.poll(() => page.locator('.tree-children').count()).toBeGreaterThan(0);

    await page.locator('.tree-ctrl-btn', { hasText: /collapse/i }).click();
    await expect.poll(() => page.locator('.tree-children').count()).toBe(0);
  });

  test('TC-F04: search filters + filter banner + clear', async ({ page }) => {
    const search = page.locator('.tree-search-input');
    await search.fill('HQ');

    // Filter banner appears with a result count when there are matches.
    const banner = page.locator('.tree-filter-banner');
    await expect(banner).toBeVisible({ timeout: 5_000 });

    // Clear via the ✕ button.
    await page.locator('.tree-search-clear').click();
    await expect(banner).toBeHidden();
    await expect(search).toHaveValue('');
  });

  test('TC-F04b: pressing "/" focuses the tree search input', async ({ page }) => {
    // Move focus to a non-input element so the document-level "/" shortcut fires
    // (the handler bails when focus is already inside an input/textarea/select).
    await page.getByRole('heading', { level: 1 }).first().click();
    await page.keyboard.press('/');
    await expect(page.locator('.tree-search-input')).toBeFocused({ timeout: 5_000 });
  });

  test('TC-F05: context menu shows the full action set', async ({ page }) => {
    const firstRow = page.locator('.tree-row').first();
    await firstRow.hover();
    await firstRow.locator('.tr-action').click();

    const menu = page.locator('.p-menu');
    await expect(menu).toBeVisible({ timeout: 5_000 });

    await expect(menu.locator('.p-menuitem-link', { hasText: /edit/i }).first()).toBeVisible();
    await expect(menu.locator('.p-menuitem-link', { hasText: /add child/i })).toBeVisible();
    await expect(menu.locator('.p-menuitem-link', { hasText: /quick-add/i })).toBeVisible();
    await expect(menu.locator('.p-menuitem-link', { hasText: /view detail/i })).toBeVisible();

    // Delete is the danger item.
    await expect(page.locator('.p-menuitem-danger')).toBeVisible();
  });

  test('TC-F06: row click opens NodePreviewDialog with footer actions', async ({ page }) => {
    await page.locator('.tree-row').first().click();

    const dialog = page.locator('.p-dialog');
    await expect(dialog).toBeVisible({ timeout: 5_000 });

    // Badge(s) inside the dialog body.
    await expect(dialog.locator('.p-tag').first()).toBeVisible();

    // Footer buttons: Edit / Full details / Close. Scope to the footer — the
    // dialog header also renders a "Close" (X) icon button.
    const footer = dialog.locator('.p-dialog-footer');
    await expect(footer.getByRole('button', { name: /edit/i })).toBeVisible();
    await expect(footer.getByRole('button', { name: /full details/i })).toBeVisible();
    await expect(footer.getByRole('button', { name: /^close$/i })).toBeVisible();
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Suite: Office Form (full-page fallback at /admin/offices/new)
// ─────────────────────────────────────────────────────────────────────────────

test.describe('Offices — Form', () => {
  test('TC-F07: create an office, then return to the list', async ({ page }) => {
    await gotoTree(page);

    // "Add office" is a header link → navigates to the full-page form.
    await page.getByRole('link', { name: /add office/i }).click();
    await expect(page).toHaveURL(/\/admin\/offices\/new/, { timeout: 10_000 });

    // Form chrome: title + code input.
    const codeInput = page.locator('input[placeholder="e.g. HOSP-NYC-01"]');
    await expect(codeInput).toBeVisible({ timeout: 10_000 });

    const code = `E2E-${Date.now()}`;
    await codeInput.fill(code);
    await page.locator('input[placeholder="Office display name"]').fill('E2E Test Office');

    await page.getByRole('button', { name: /^Create office$/i }).click();

    // On success the form navigates back to the list (no longer on /new).
    await page.waitForURL((url) => !url.pathname.endsWith('/new'), { timeout: 15_000 });
    await expect(page).toHaveURL(/\/admin\/offices(\?.*)?$/);
  });

  test('TC-F09: empty code shows a validation error', async ({ page }) => {
    await page.goto('/admin/offices/new');
    await expect(page.locator('input[placeholder="e.g. HOSP-NYC-01"]')).toBeVisible({ timeout: 10_000 });

    // Submit with an empty code.
    await page.getByRole('button', { name: /^Create office$/i }).click();

    // Inline error message under the code field.
    await expect(page.getByText(/letters, numbers/i).first()).toBeVisible({ timeout: 5_000 });

    // Still on the form (submission blocked).
    await expect(page).toHaveURL(/\/admin\/offices\/new/);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Suite: Tree / Map toggle
// ─────────────────────────────────────────────────────────────────────────────

test.describe('Offices — Map View', () => {
  test('TC-F14: toggle between Tree and Map via the SelectButton', async ({ page }) => {
    await gotoTree(page);

    const toggle = page.locator('.p-selectbutton');
    await expect(toggle).toBeVisible();

    // Switch to Map.
    await toggle.getByText('Map', { exact: true }).click();
    // Leaflet container renders (lazy import) — give it room to mount.
    await expect(page.locator('.leaflet-container')).toBeVisible({ timeout: 15_000 });

    // Switch back to Tree.
    await toggle.getByText('Tree', { exact: true }).click();
    await expect(page.locator('.tree-body')).toBeVisible({ timeout: 10_000 });
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Suite: Detail navigation
// ─────────────────────────────────────────────────────────────────────────────

test.describe('Offices — Detail', () => {
  test('TC-F16: row → Full details navigates to the detail hero', async ({ page }) => {
    await gotoTree(page);

    await page.locator('.tree-row').first().click();
    const dialog = page.locator('.p-dialog');
    await expect(dialog).toBeVisible({ timeout: 5_000 });

    await dialog.getByRole('button', { name: /full details/i }).click();

    // Lands on the detail page for a specific office id.
    await page.waitForURL(/\/admin\/offices\/[^/]+$/, { timeout: 10_000 });

    // Detail hero: title + badges + Edit/Back actions.
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible({ timeout: 10_000 });
    await expect(page.locator('.p-tag').first()).toBeVisible();
    await expect(page.getByRole('link', { name: /^Back$/i })).toBeVisible();
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Suite: Trash
// ─────────────────────────────────────────────────────────────────────────────

test.describe('Offices — Trash', () => {
  test('TC-F12/F13: trash page loads (empty state or table)', async ({ page }) => {
    await page.goto('/admin/offices/trash');
    await expect(page).toHaveURL(/\/admin\/offices\/trash/);

    // The page header title is always present.
    await expect(page.getByRole('heading', { name: /trash/i }).first()).toBeVisible({ timeout: 10_000 });

    // Either the table wrapper (with restore buttons) or the empty state shows.
    const tableWrap = page.locator('.trash-table-wrap');
    const emptyState = page.getByText(/trash is empty/i);
    await expect(tableWrap.or(emptyState)).toBeVisible({ timeout: 10_000 });
  });
});
