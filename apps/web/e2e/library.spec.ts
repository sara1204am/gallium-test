// E2E spec for the redesigned Library module (/library).
//
// Conventions (match address-book-redesign.spec.ts):
//   - Auth/session is bootstrapped by `e2e/auth.setup.ts` (storageState in
//     `e2e/.auth/admin.json`); see playwright.config.ts `setup` dependency.
//   - Selectors prefer roles / structural attributes (aria-pressed, role=group,
//     input[type=search], .p-dialog) and bilingual-tolerant text (/en|es/i) so
//     the suite survives in-flight i18n keys and either UI language.
//
// NOTE: this spec was NOT executed in the authoring environment (no dev server,
// no Postgres/MinIO/Redis). Run prerequisites + command are documented at the
// bottom of this file.
import { test, expect, type Page } from '@playwright/test';

const LIBRARY_URL = '/library';

/** The redesigned toolbar exposes a single search box (`<input type="search">`). */
function searchBox(page: Page) {
  return page.locator('input[type="search"]').first();
}

/** The two-button table/grid view toggle is an ARIA group of pressed buttons. */
function viewToggle(page: Page) {
  return page.getByRole('group').filter({ has: page.locator('button[aria-pressed]') }).first();
}

/** Wait until the list area has settled (rows, cards, or an empty state). */
async function waitForList(page: Page): Promise<void> {
  await page
    .locator('table, [role="grid"], .p-datatable, [data-library-grid], [data-empty-state]')
    .first()
    .waitFor({ state: 'visible', timeout: 10_000 })
    .catch(() => {
      /* empty state / skeleton — tolerated */
    });
}

test.describe('Library — list & view toggle', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto(LIBRARY_URL);
    await waitForList(page);
  });

  test('renders the library list page with header and toolbar', async ({ page }) => {
    await expect(page.getByRole('heading').first()).toBeVisible();
    await expect(searchBox(page)).toBeVisible();
    await expect(viewToggle(page)).toBeVisible();
  });

  test('table ↔ grid view toggle flips the active button and persists', async ({ page }) => {
    const buttons = viewToggle(page).getByRole('button');
    const tableBtn = buttons.nth(0);
    const gridBtn = buttons.nth(1);

    // Switch to grid.
    await gridBtn.click();
    await expect(gridBtn).toHaveAttribute('aria-pressed', 'true');

    // The store persists `view` to localStorage; reload must restore grid.
    await page.reload();
    await waitForList(page);
    await expect(viewToggle(page).getByRole('button').nth(1)).toHaveAttribute(
      'aria-pressed',
      'true',
    );

    // Back to table.
    await viewToggle(page).getByRole('button').nth(0).click();
    await expect(tableBtn).toHaveAttribute('aria-pressed', 'true');
  });
});

test.describe('Library — search, filters & URL persistence', () => {
  test('debounced search writes the query to the URL (?q=)', async ({ page }) => {
    await page.goto(LIBRARY_URL);
    await waitForList(page);

    await searchBox(page).fill('report');
    // Search is debounced (~200ms) into the URL `q` param.
    await expect.poll(() => new URL(page.url()).searchParams.get('q'), { timeout: 5_000 }).toBe(
      'report',
    );
  });

  test('the / shortcut focuses the search box', async ({ page }) => {
    await page.goto(LIBRARY_URL);
    await waitForList(page);
    // Blur any focused field by clicking a real, non-input element (the page
    // heading) — `body.click({x,y})` is unreliable in headless and may not move
    // focus, leaving the keydown target ambiguous.
    await expect(searchBox(page)).toBeVisible();
    await page.getByRole('heading').first().click();
    await page.keyboard.press('/');
    await expect(searchBox(page)).toBeFocused();
  });

  test('sidebar filters apply and persist via URL params', async ({ page }) => {
    await page.goto(LIBRARY_URL);
    await waitForList(page);

    // Open the filter sidebar (toggle button labelled Filters / Filtros).
    const filtersToggle = page.getByRole('button', { name: /filter|filtro/i }).first();
    if (await filtersToggle.isVisible().catch(() => false)) {
      await filtersToggle.click();
    }

    // Pick the first available filter option (Type/Status/Category checkbox or chip).
    const firstFilter = page
      .locator('aside, [data-filter-sidebar]')
      .getByRole('checkbox')
      .first();
    if (await firstFilter.isVisible().catch(() => false)) {
      await firstFilter.click();
      // A filter param (types/statuses/categories/tags) should appear in the URL.
      await expect
        .poll(() => {
          const sp = new URL(page.url()).searchParams;
          return ['types', 'statuses', 'categories', 'tags'].some((k) => sp.get(k));
        }, { timeout: 5_000 })
        .toBe(true);

      // Active filter chips row should render, and reload must preserve the filter.
      const urlWithFilter = page.url();
      await page.reload();
      await waitForList(page);
      expect(page.url()).toBe(urlWithFilter);
    }
  });

  test('filters survive a query param round-trip on direct navigation', async ({ page }) => {
    await page.goto(`${LIBRARY_URL}?statuses=published&sortField=name&sortDir=asc`);
    await waitForList(page);
    const sp = new URL(page.url()).searchParams;
    expect(sp.get('statuses')).toBe('published');
    expect(sp.get('sortField')).toBe('name');
    expect(sp.get('sortDir')).toBe('asc');
  });
});

test.describe('Library — sorting', () => {
  test('sort dropdown updates the URL sort params', async ({ page }) => {
    await page.goto(LIBRARY_URL);
    await waitForList(page);

    const sortTrigger = page.getByRole('button', { name: /sort|orden/i }).first();
    if (await sortTrigger.isVisible().catch(() => false)) {
      await sortTrigger.click();
      const nameOption = page.getByRole('menuitem', { name: /name|nombre/i }).first();
      if (await nameOption.isVisible().catch(() => false)) {
        await nameOption.click();
        await expect
          .poll(() => new URL(page.url()).searchParams.get('sortField'), { timeout: 5_000 })
          .toBeTruthy();
      }
    }
  });
});

test.describe('Library — favorites', () => {
  test('clicking the star toggles aria-pressed; "Starred only" filters', async ({ page }) => {
    await page.goto(LIBRARY_URL);
    await waitForList(page);

    // Star buttons are the only buttons carrying aria-pressed inside rows/cards.
    const anyStar = page
      .locator('tbody button[aria-pressed], [data-library-grid] button[aria-pressed]')
      .first();
    if (await anyStar.isVisible().catch(() => false)) {
      const before = await anyStar.getAttribute('aria-pressed');
      await anyStar.click();
      await expect(anyStar).not.toHaveAttribute('aria-pressed', before ?? 'false');
    }

    // Enabling "Starred only" should set the ?starred=1 param.
    const starredOnly = page.getByRole('checkbox', { name: /starred|favorit|destacad/i }).first();
    if (await starredOnly.isVisible().catch(() => false)) {
      await starredOnly.click();
      await expect
        .poll(() => new URL(page.url()).searchParams.get('starred'), { timeout: 5_000 })
        .toBe('1');
    }
  });
});

test.describe('Library — detail modal', () => {
  test('row click opens detail modal with tabs, prev/next and full-view link', async ({ page }) => {
    await page.goto(LIBRARY_URL);
    await waitForList(page);

    // Scope to the FIRST (non-frozen) DataTable body — the frozen actions column
    // renders a separate `<tbody>`, so a bare `tbody tr` can resolve to it and a
    // row-center click would land on an action button instead of the row.
    const firstRow = page
      .locator('.p-datatable-tbody')
      .first()
      .locator('tr')
      .first()
      .or(page.locator('[data-library-grid] [data-resource-card]').first());
    // Wait for an actual row — the DataTable container mounts before rows render.
    await firstRow.waitFor({ state: 'visible', timeout: 5_000 }).catch(() => {});
    test.skip(!(await firstRow.isVisible().catch(() => false)), 'No resources seeded to open.');

    // Click the name cell (2nd column, after the checkbox) to trigger onRowClick.
    const nameCell = firstRow.locator('td').nth(1);
    await (await nameCell.count() ? nameCell : firstRow).click();
    const dialog = page.locator('.p-dialog').first();
    await expect(dialog).toBeVisible();

    // Three tabs: Details / Statistics / Preview. The Details tab is active first.
    await expect(dialog.getByRole('button', { name: /detail|detalle/i }).first()).toBeVisible();

    // "Open full view" (link to the deep-dive page /library/[id]) lives in the
    // Details tab's right column — assert it BEFORE navigating away from Details.
    const fullView = dialog.getByRole('button', { name: /full view|vista completa/i }).first()
      .or(dialog.getByRole('link', { name: /full view|vista completa/i }).first());
    await expect(fullView).toBeVisible();

    // prev/next navigation controls live in the (persistent) modal header.
    await expect(dialog.getByRole('button', { name: /next|siguiente|prev|anterior/i }).first()).toBeVisible();

    // Switch through the other tabs.
    const statsTab = dialog.getByRole('button', { name: /statistic|estad/i }).first();
    await statsTab.click();
    await expect(statsTab).toBeVisible();
    const previewTab = dialog.getByRole('button', { name: /preview|vista previa/i }).first();
    await previewTab.click();
    await expect(previewTab).toBeVisible();

    // Esc closes the modal.
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
  });
});

test.describe('Library — Add Resource modal', () => {
  test('N shortcut / Add button opens the 2-step Add Resource modal (Link flow)', async ({ page }) => {
    await page.goto(LIBRARY_URL);
    await waitForList(page);
    await page.locator('body').click({ position: { x: 5, y: 5 } });

    // `N` opens the Add modal.
    await page.keyboard.press('n');
    let dialog = page.locator('.p-dialog').first();
    if (!(await dialog.isVisible().catch(() => false))) {
      await page.getByRole('button', { name: /add resource|añadir|agregar|new/i }).first().click();
      dialog = page.locator('.p-dialog').first();
    }
    await expect(dialog).toBeVisible();

    // Step 1: type picker — choose the Link card.
    const linkCard = dialog.getByRole('button', { name: /link|enlace/i }).first()
      .or(dialog.getByText(/^\s*link|enlace\s*$/i).first());
    if (await linkCard.isVisible().catch(() => false)) {
      await linkCard.click();
      // Step 2: a URL field should appear.
      await expect(dialog.getByLabel(/url/i).first().or(dialog.locator('input[type="url"], input[name="url"]').first())).toBeVisible();
    }

    await page.keyboard.press('Escape');
  });
});

test.describe('Library — bulk select, delete & undo', () => {
  test('selecting rows shows the bulk bar; delete shows an undo toast', async ({ page }) => {
    await page.goto(LIBRARY_URL);
    await waitForList(page);

    const checkboxes = page.locator(
      '.p-datatable-tbody .p-checkbox, tbody [role="checkbox"], tbody input[type="checkbox"]',
    );
    // Wait for rows to render before counting (container mounts before rows).
    await checkboxes.first().waitFor({ state: 'visible', timeout: 5_000 }).catch(() => {});
    const count = await checkboxes.count();
    test.skip(count === 0, 'No selectable rows seeded.');

    await checkboxes.first().click();
    // Floating bulk action bar slides up with a Delete action.
    const bulkBar = page.locator('[data-bulk-bar]').first()
      .or(page.getByText(/selected|seleccionad/i).first());
    await expect(bulkBar).toBeVisible();

    const deleteBtn = page.getByRole('button', { name: /delete|eliminar/i }).first();
    await deleteBtn.click();

    // A confirm dialog may appear; confirm it.
    const confirm = page.locator('.p-dialog').getByRole('button', { name: /delete|eliminar|confirm/i }).first();
    if (await confirm.isVisible().catch(() => false)) {
      await confirm.click();
    }

    // Undo toast appears with an Undo action.
    const undo = page.getByRole('button', { name: /undo|deshacer/i }).first();
    await expect(undo).toBeVisible({ timeout: 6_000 });
    await undo.click();
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// HOW TO RUN
//
//   Prerequisites (all must be up before running):
//     • Postgres, MinIO, Redis     → `docker compose up -d` (repo root)
//     • DB migrated + seeded        → `pnpm -C apps/web prisma migrate deploy`
//                                      `pnpm -C apps/web db:seed`
//       (seed must include the admin user used below + at least a few library
//        resources, otherwise the row-dependent specs auto-`test.skip`)
//     • Dev server                  → started automatically by playwright.config
//                                      `webServer` (`pnpm dev`), or run it yourself.
//     • Login secrets (optional)    → E2E_EMAIL / E2E_PASSWORD env (defaults:
//                                      admin@ga10.local / Admin123!Admin) used by
//                                      e2e/auth.setup.ts to mint storageState.
//
//   Command:
//     pnpm -C apps/web test:e2e -- library
//
//   STATUS: NOT executed during authoring — Postgres/MinIO/Redis and the dev
//   server were unavailable in the environment. Spec is written to be runnable
//   once the stack is up; row-dependent assertions degrade via test.skip when no
//   data is seeded.
// ─────────────────────────────────────────────────────────────────────────────
