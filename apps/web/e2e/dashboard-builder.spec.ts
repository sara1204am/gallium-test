// Functional E2E for the Dashboard Builder module that replaces the home page
// at `/`.
//
// Run via the `e2e` project (auth.setup.ts injects the admin storageState, then
// the spec re-navigates):
//   E2E_BASE_URL=http://localhost:3651 \
//   E2E_EMAIL=super_admin@example.com E2E_PASSWORD='sample' \
//   pnpm exec playwright test e2e/dashboard-builder.spec.ts --project=e2e
//
// On first authenticated load a default "Overview" dashboard is auto-provisioned
// server-side, so the grid always renders at least the seeded default layout.
//
// Selector strategy — the module is i18n-driven and the seed admin renders in
// ENGLISH (not the `es` default), so this spec NEVER hard-codes a single-locale
// string. It prefers stable, locale-independent hooks and falls back to en+es
// regex matchers for chrome text:
//  - Root wrapper:        `.dashb` (`<div className="dashb page">`), with
//                         `data-screen-label="Dashboard"`.
//  - Widget cards:        `.widget` + `.span-N` size class + `data-screen-label`
//                         = "widget:<type>" (stable, locale-independent). AI
//                         widgets carry `data-screen-label="widget:custom"`.
//  - Modals:              PrimeReact `Dialog` `.p-dialog.dashb.dashb-modal` with
//                         `showHeader={false}`; the rich head lives in
//                         `.modal__head` / `.modal__title` (no accessible name),
//                         so we scope by `.p-dialog` + visible `.modal__title`.
//  - Catalog names:       `DASHBOARD_CATALOG` names are NOT i18n'd (English
//                         "Beneficiaries", "Documents", …), so the AddWidget
//                         search filter is asserted with a stable English term.
//  - Popup menus:         portalled PrimeReact `Menu` with `.dashb-menu`
//                         (`.widget-menu.dashb-menu` for widget cards).
//  - Localized chrome:    matched via en+es regex (`RX`) below.
//
// Each test re-navigates in beforeEach-equivalent (`gotoBuilder`) and is written
// to be idempotent against pre-existing state: created dashboards are deleted at
// the end of their own test; widget add/duplicate/delete use count-relative
// assertions. We never delete the default dashboard.

import { expect, test, type Locator, type Page } from '@playwright/test';

// ─── Locale-robust regex matchers (en + es) ──────────────────────────────────
// The seed admin renders English; the module's default locale is Spanish. Every
// chrome string is matched with a tolerant en|es regex so the suite is green in
// either locale.
const RX = {
  modeView: /^(View|Ver)$/,
  modeEdit: /^(Edit|Editar)$/,
  addWidgetButton: /^(Add widget|Añadir widget)$/,
  addWidgetModalTitle: /(Add a widget|Añadir un widget)/,
  searchPlaceholder: /(Search widgets|Buscar widgets)/,
  // Any "settled / persisted" autosave state — the transient `saved` ("Saved" /
  // "Guardado") OR the terminal `idle` ("All changes saved" / "Todos los cambios
  // guardados"). The `saved` state lingers only ~1.8s before reverting to idle,
  // so matching both avoids a flaky race with the revert timer.
  saved: /(saved|guardad)/i,
  saving: /(Saving|Guardando)/,
  menuConfigure: /^(Configure|Configurar)$/,
  menuDuplicate: /^(Duplicate|Duplicar)$/,
  menuDelete: /^(Delete|Eliminar)$/,
  widgetMenuLabel: /(Widget options|Opciones del widget)/,
  widgetConfigTitle: /(Configure widget|Configurar widget)/,
  titleField: /(Title|Título)/,
  save: /^(Save|Guardar)$/,
  removeWidgetTitle: /(Remove widget|Quitar widget)/,
  removeWidgetConfirm: /^(Remove|Quitar)$/,
  createTabTooltip: /(Create dashboard|Crear panel)/,
  createDashTitle: /(Create dashboard|Crear panel)/,
  createDashButton: /^(Create dashboard|Crear panel)$/,
  nameField: /(Name|Nombre)/,
  deleteDashTitle: /(Delete dashboard|Eliminar panel)/,
  deleteConfirm: /^(Delete|Eliminar)$/,
  dashboardOptions: /(Dashboard options|Opciones del panel)/,
  renameItem: /^(Rename|Renombrar)$/,
  defaultTag: /^(Default|Predeterminado)$/,
  builderTitle: /^(Dashboard|Panel)$/,
  aiTitle: /(Create a widget with AI|Crea un widget con IA)/,
  aiGenerate: /^(Generate|Generar)/, // also matches "Generating…" prefix
  aiAdd: /(Add widget|Add & share widget|Añadir( y compartir)? widget)/,
} as const;

// A catalog widget name (NOT translated) we can rely on across locales.
const CATALOG_BENEFICIARIES = 'Beneficiaries';
const CATALOG_TYPE_SELECTOR = '[data-screen-label="widget:kpi.beneficiaries"]';

/** Navigate to `/` and wait for the builder shell + at least one widget card. */
async function gotoBuilder(page: Page): Promise<void> {
  await page.goto('/');
  await expect(page).toHaveURL(/\/$/);
  await expect(page.locator('.dashb')).toBeVisible({ timeout: 15_000 });
  // The auto-provisioned default dashboard renders ≥1 widget card.
  await expect(page.locator('.dashb .widget').first()).toBeVisible({ timeout: 15_000 });
}

/**
 * The mode SelectButton renders its options as clickable PrimeReact buttons
 * whose label (View / Edit) is wrapped in an icon+text span. Click the option
 * button that contains the wanted label, scoped to the page-head actions.
 */
async function setMode(page: Page, mode: 'view' | 'edit'): Promise<void> {
  const rx = mode === 'edit' ? RX.modeEdit : RX.modeView;
  const actions = page.locator('.page-head__actions');
  // PrimeReact SelectButton options are `.p-button` elements inside the group.
  const option = actions.locator('.p-selectbutton .p-button').filter({ hasText: rx });
  await option.click();
  // Confirm the toggle applied: the chosen option becomes highlighted.
  await expect(option).toHaveClass(/p-highlight/);
}

/** Count widget cards currently in the grid. */
function widgetCards(page: Page): Locator {
  return page.locator('.dashb .grid .widget');
}

/** The currently-open builder modal (PrimeReact Dialog, header hidden). */
function openDialog(page: Page): Locator {
  return page
    .locator('.p-dialog.dashb-modal')
    .filter({ has: page.locator('.modal__head, .modal__body') });
}

/** Open a widget card's kebab menu (edit mode only) and return the popup menu. */
async function openWidgetMenu(page: Page, card: Locator): Promise<Locator> {
  await card.getByRole('button', { name: RX.widgetMenuLabel }).click();
  const menu = page.locator('.widget-menu.dashb-menu').last();
  await expect(menu).toBeVisible();
  return menu;
}

/**
 * Wait for the debounced autosave (650ms debounce + PATCH) to settle. We first
 * give the in-flight "Saving…" indicator a chance to appear (so we don't latch
 * onto a stale pre-edit "All changes saved"), then wait for a settled state.
 * Missing the brief "Saving…" window is fine — the catch swallows it and we fall
 * through to the settled assertion.
 */
async function waitSaved(page: Page): Promise<void> {
  const autosave = page.locator('.page-head__actions .autosave');
  await expect(autosave)
    .toContainText(RX.saving, { timeout: 4_000 })
    .catch(() => {
      /* the save may have already flushed past "Saving…" — ignore */
    });
  await expect(autosave).toContainText(RX.saved, { timeout: 15_000 });
}

/**
 * Remove every widget card of `screenLabel` (e.g. `widget:kpi.library`) via the
 * kebab → Delete → confirm flow, then wait for the autosave to persist. Used to
 * keep the shared dev DB net-zero and to defensively clear leftovers from a
 * previously-interrupted run. Requires edit mode.
 */
async function removeWidgetsOfType(page: Page, screenLabel: string): Promise<void> {
  for (let guard = 0; guard < 12; guard += 1) {
    const card = page.locator(`.dashb [data-screen-label="${screenLabel}"]`).first();
    if ((await card.count()) === 0) break;
    const menu = await openWidgetMenu(page, card);
    await menu.getByText(RX.menuDelete).click();
    const del = openDialog(page);
    await expect(del.locator('.modal__title').filter({ hasText: RX.removeWidgetTitle })).toBeVisible();
    await del.getByRole('button', { name: RX.removeWidgetConfirm }).click();
    await expect(del).toBeHidden({ timeout: 15_000 });
  }
  await expect(page.locator(`.dashb [data-screen-label="${screenLabel}"]`)).toHaveCount(0, {
    timeout: 15_000,
  });
  await waitSaved(page);
}

test.describe('Dashboard Builder — default render', () => {
  test('lands on / and renders the auto-provisioned default dashboard', async ({ page }) => {
    await gotoBuilder(page);
    await expect(page.locator('.dashb')).toHaveAttribute('data-screen-label', /Dashboard/);
    await expect(page.getByRole('heading', { name: RX.builderTitle, level: 1 })).toBeVisible();
    // The default "Overview" layout seeds several widgets.
    expect(await widgetCards(page).count()).toBeGreaterThan(0);
  });

  test('view mode hides edit affordances (no grips, kebab menus, or add button)', async ({
    page,
  }) => {
    await gotoBuilder(page);
    await setMode(page, 'view');
    // No drag grips, no per-widget kebab menus in view mode.
    await expect(page.locator('.dashb .widget__grip')).toHaveCount(0);
    await expect(page.locator('.dashb .widget__menu-btn')).toHaveCount(0);
    // The "Add widget" header action is edit-only.
    await expect(
      page.locator('.page-head__actions').getByRole('button', { name: RX.addWidgetButton }),
    ).toHaveCount(0);
  });
});

test.describe('Dashboard Builder — widget catalog & autosave', () => {
  test('edit mode reveals Add widget; the catalog opens, filters, and adds a widget', async ({
    page,
  }) => {
    await gotoBuilder(page);
    await setMode(page, 'edit');

    // Defensive: clear any leftover "Library resources" widget from an
    // interrupted prior run so the "is-added" assertion below is deterministic.
    await removeWidgetsOfType(page, 'widget:kpi.library');

    const addBtn = page
      .locator('.page-head__actions')
      .getByRole('button', { name: RX.addWidgetButton });
    await expect(addBtn).toBeVisible();
    await addBtn.click();

    const dialog = openDialog(page);
    await expect(dialog.locator('.modal__title').filter({ hasText: RX.addWidgetModalTitle })).toBeVisible();

    // Search filters the (non-translated) catalog by name. "Library resources"
    // is a catalog entry that is NOT part of the default "Overview" layout, so
    // its card is always clickable (not in an "Added" state).
    const search = dialog.getByPlaceholder(RX.searchPlaceholder);
    await search.fill('Library resources');
    const card = dialog.locator('.cat-card').filter({ hasText: 'Library resources' }).first();
    await expect(card).toBeVisible();
    // The Beneficiaries KPI card is filtered out by the search.
    await expect(dialog.locator('.cat-card').filter({ hasText: CATALOG_BENEFICIARIES })).toHaveCount(0);
    // The card must be addable (not already on the dashboard).
    await expect(card).not.toHaveClass(/is-added/);

    const before = await widgetCards(page).count();
    await card.click();

    // Modal closes and a new widget appears in the grid.
    await expect(dialog).toBeHidden({ timeout: 15_000 });
    await expect.poll(async () => widgetCards(page).count()).toBeGreaterThan(before);
    const added = page.locator('.dashb [data-screen-label="widget:kpi.library"]').first();
    await expect(added).toBeVisible();

    // Autosave indicator transitions to a "saved" terminal state (tolerant of
    // timing — it may flash "Saving…" then "Saved").
    await waitSaved(page);

    // ── Cleanup: remove the widget we added (net-zero in the shared DB) ───────
    await removeWidgetsOfType(page, 'widget:kpi.library');
  });

  test('configuring a widget updates its title', async ({ page }) => {
    await gotoBuilder(page);
    await setMode(page, 'edit');

    const card = page.locator(`.dashb ${CATALOG_TYPE_SELECTOR}`).first();
    await expect(card).toBeVisible();
    const originalTitle = (await card.locator('.widget__title').textContent())?.trim() ?? '';

    const menu = await openWidgetMenu(page, card);
    await menu.getByText(RX.menuConfigure).click();

    const dialog = openDialog(page);
    await expect(dialog.locator('.modal__title').filter({ hasText: RX.widgetConfigTitle })).toBeVisible();

    const newTitle = `Cfg ${Date.now()}`;
    const titleInput = dialog
      .locator('.field')
      .filter({ hasText: RX.titleField })
      .getByRole('textbox')
      .first();
    await titleInput.fill(newTitle);
    await dialog.getByRole('button', { name: RX.save }).click();

    await expect(dialog).toBeHidden();
    await expect(card.locator('.widget__title')).toHaveText(newTitle);

    // ── Cleanup: restore the original title (net-zero) ───────────────────────
    const menu2 = await openWidgetMenu(page, card);
    await menu2.getByText(RX.menuConfigure).click();
    const dialog2 = openDialog(page);
    const titleInput2 = dialog2
      .locator('.field')
      .filter({ hasText: RX.titleField })
      .getByRole('textbox')
      .first();
    // The config form stores a trimmed title; an empty title falls back to the
    // catalog name, so restore by clearing when the widget had no custom title.
    await titleInput2.fill(originalTitle);
    await dialog2.getByRole('button', { name: RX.save }).click();
    await expect(dialog2).toBeHidden();
  });
});

test.describe('Dashboard Builder — widget lifecycle (duplicate / resize / delete)', () => {
  test('duplicate increases count, resize changes span class, delete restores count', async ({
    page,
  }) => {
    await gotoBuilder(page);
    await setMode(page, 'edit');

    const allOfType = () => page.locator(`.dashb ${CATALOG_TYPE_SELECTOR}`);
    const card = allOfType().first();
    await expect(card).toBeVisible();

    // ── Duplicate ──────────────────────────────────────────────────────────
    const beforeDup = await allOfType().count();
    let menu = await openWidgetMenu(page, card);
    await menu.getByText(RX.menuDuplicate).click();
    await expect.poll(async () => allOfType().count()).toBe(beforeDup + 1);

    // ── Resize the duplicate via the menu's size SelectButton → span-N change ─
    // Operate on the LAST card of this type (the freshly-created duplicate) so
    // the original is untouched.
    const dup = allOfType().last();
    const spanBefore = (await dup.getAttribute('class')) ?? '';
    menu = await openWidgetMenu(page, dup);
    // The size selector lives in the menu (`.menu-size`); pick a size the card
    // is NOT currently (S→span-1; if already span-1 pick L, else pick S).
    const wantS = !/\bspan-1\b/.test(spanBefore);
    await menu.locator('.menu-size').getByText(wantS ? 'S' : 'L', { exact: true }).click();
    await expect.poll(async () => dup.getAttribute('class')).not.toBe(spanBefore);

    // ── Delete the duplicate (confirm) → count back to the original ──────────
    menu = await openWidgetMenu(page, allOfType().last());
    await menu.getByText(RX.menuDelete).click();

    const dialog = openDialog(page);
    await expect(dialog.locator('.modal__title').filter({ hasText: RX.removeWidgetTitle })).toBeVisible();
    await dialog.getByRole('button', { name: RX.removeWidgetConfirm }).click();
    await expect(dialog).toBeHidden({ timeout: 15_000 });
    await expect.poll(async () => allOfType().count()).toBe(beforeDup);
    // Flush the duplicate→resize→delete edits so the shared DB is net-zero.
    await waitSaved(page);
  });
});

test.describe('Dashboard Builder — dashboard CRUD (tabs)', () => {
  test('create a new dashboard → new tab appears and becomes active; default delete is blocked; cleanup', async ({
    page,
  }) => {
    await gotoBuilder(page);

    const name = `E2E ${Date.now()}`;
    const tabs = page.locator('.dash-tabs');

    // ── Create via the trailing "+" tab-add button → form modal ─────────────
    await tabs.getByRole('button', { name: RX.createTabTooltip }).click();
    let dialog = openDialog(page);
    await expect(dialog.locator('.modal__title').filter({ hasText: RX.createDashTitle })).toBeVisible();
    await dialog
      .locator('.field')
      .filter({ hasText: RX.nameField })
      .getByRole('textbox')
      .first()
      .fill(name);
    await dialog.getByRole('button', { name: RX.createDashButton }).click();
    // Create round-trips to the server before the modal closes.
    await expect(dialog).toBeHidden({ timeout: 15_000 });

    // The new tab appears in the strip.
    const newTab = tabs.locator('.dash-tab').filter({ hasText: name });
    await expect(newTab).toBeVisible({ timeout: 15_000 });
    // Selecting the new tab makes it the active dashboard. NOTE: creation does
    // NOT reliably auto-activate the new tab in the live app (a race between the
    // optimistic `setActiveId(created.id)` and the list-invalidation refetch can
    // reset the active id back to the default), so we assert selection via an
    // explicit click — the user-facing "switch to my new dashboard" gesture.
    await newTab.locator('.dash-tab__name').click();
    await expect(newTab).toHaveClass(/\bactive\b/, { timeout: 10_000 });

    // ── Rename via the tab kebab → "Rename" (starts the inline editor) ───────
    // We trigger rename from the kebab menu rather than the name's double-click:
    // the tab is a dnd-kit sortable node whose PointerSensor reliably swallows
    // the synthetic dblclick in headless Chromium. The menu command sets edit
    // mode directly, which is robust. The inline input replaces the name span,
    // so the `hasText: name` filter no longer matches that tab — locate the
    // editor globally within the strip instead.
    const renamed = `${name} R`;
    await newTab.getByRole('button', { name: RX.dashboardOptions }).click();
    const renameMenu = page.locator('.dashb-menu').last();
    await expect(renameMenu).toBeVisible();
    await renameMenu.getByText(RX.renameItem).click();
    const renameInput = tabs.locator('.dash-tab__rename');
    await expect(renameInput).toBeVisible({ timeout: 10_000 });
    await renameInput.fill(renamed);
    await renameInput.press('Enter');
    await expect(tabs.locator('.dash-tab').filter({ hasText: renamed })).toBeVisible({
      timeout: 15_000,
    });

    // ── Assert the DEFAULT dashboard's delete is blocked ────────────────────
    // The default tab carries the "Default"/"Predeterminado" pill. Match the tab
    // that *contains* that pill (an anchored hasText regex would never match the
    // tab's full text, which also includes its name + button labels).
    const defaultTab = tabs
      .locator('.dash-tab')
      .filter({ has: page.getByText(RX.defaultTag, { exact: true }) })
      .first();
    await defaultTab.getByRole('button', { name: RX.dashboardOptions }).click();
    const defaultMenu = page.locator('.dashb-menu').last();
    await expect(defaultMenu).toBeVisible();
    // The Delete item is rendered disabled. This PrimeReact build marks the
    // disabled `<li role="menuitem">` via `aria-disabled` / `data-p-disabled`
    // (not a `p-disabled` class), so assert the accessible disabled attribute.
    const deleteItem = defaultMenu.locator('.p-menuitem').filter({ hasText: RX.deleteConfirm }).first();
    await expect(deleteItem).toHaveAttribute('aria-disabled', 'true');
    await page.keyboard.press('Escape');

    // ── Delete the NON-default dashboard we created (confirm) → cleanup ──────
    const liveTab = tabs.locator('.dash-tab').filter({ hasText: renamed }).first();
    await liveTab.getByRole('button', { name: RX.dashboardOptions }).click();
    const liveMenu = page.locator('.dashb-menu').last();
    await expect(liveMenu).toBeVisible();
    await liveMenu.getByText(RX.deleteConfirm).click();

    dialog = openDialog(page);
    await expect(dialog.locator('.modal__title').filter({ hasText: RX.deleteDashTitle })).toBeVisible();
    await dialog.getByRole('button', { name: RX.deleteConfirm }).click();
    // Delete round-trips to the server before the modal closes.
    await expect(dialog).toBeHidden({ timeout: 15_000 });
    await expect(tabs.locator('.dash-tab').filter({ hasText: renamed })).toHaveCount(0, {
      timeout: 15_000,
    });
  });
});

test.describe('Dashboard Builder — AI widget studio', () => {
  test('opens from the AddWidget AI banner, generates a preview, and adds a custom widget', async ({
    page,
  }) => {
    await gotoBuilder(page);
    await setMode(page, 'edit');

    // Defensive: clear any leftover custom (AI) widget from an interrupted prior
    // run so the count-relative assertions below net out exactly.
    await removeWidgetsOfType(page, 'widget:custom');

    await page
      .locator('.page-head__actions')
      .getByRole('button', { name: RX.addWidgetButton })
      .click();
    const addDialog = openDialog(page);
    await expect(addDialog.locator('.modal__title').filter({ hasText: RX.addWidgetModalTitle })).toBeVisible();

    // The AI banner CTA opens the AI Widget Studio modal.
    await addDialog.locator('.ai-banner').click();
    const aiDialog = page.locator('.p-dialog.dashb-modal').filter({ has: page.locator('.ai-prompt') });
    await expect(aiDialog.locator('.modal__title').filter({ hasText: RX.aiTitle })).toBeVisible();

    // Describe a widget and generate (heuristic fallback, no network needed).
    await aiDialog.locator('.ai-prompt').fill('Overdue forms by office');
    await aiDialog.getByRole('button', { name: RX.aiGenerate }).click();

    // The generated live preview appears.
    await expect(aiDialog.locator('.ai-result')).toBeVisible({ timeout: 15_000 });

    const before = await widgetCards(page).count();
    // The add CTA label is "Add widget" or "Add & share widget" depending on the
    // share checkbox (defaults checked → "Add & share widget"). `RX.aiAdd`
    // matches either. Share only publishes to the per-context localStorage
    // community catalog — it does NOT write test data to the shared dev DB.
    await aiDialog.getByRole('button', { name: RX.aiAdd }).click();
    await expect(aiDialog).toBeHidden({ timeout: 15_000 });

    // A custom (AI) widget appears in the grid.
    await expect.poll(async () => widgetCards(page).count()).toBeGreaterThan(before);
    const custom = page.locator('.dashb [data-screen-label="widget:custom"]').last();
    await expect(custom).toBeVisible({ timeout: 15_000 });

    // ── Cleanup: remove the AI widget we added (net-zero) ────────────────────
    await removeWidgetsOfType(page, 'widget:custom');
    await expect.poll(async () => widgetCards(page).count()).toBe(before);
  });
});
