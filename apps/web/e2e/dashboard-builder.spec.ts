// Functional E2E for the Dashboard Builder module that replaces the home page
// at `/`.
//
// Run via the default config (targets the running dev server — note dev runs on
// :3650):
//   E2E_BASE_URL=http://localhost:3650 pnpm exec playwright test e2e/dashboard-builder.spec.ts
//
// Auth: the `e2e` Playwright project injects the admin storageState produced by
// auth.setup.ts (admin@ga10.local / Admin123!Admin), so tests just `page.goto`.
// On first authenticated load a default "Overview" dashboard is auto-provisioned
// server-side, so the grid always renders at least the seeded default layout.
//
// Selector strategy (the module is i18n-driven; default locale is `es`):
//  - Root wrapper:        `.dashb` (`<div className="dashb page">`).
//  - Widget cards:        `.widget` + `.span-N` size class + `data-screen-label`
//                         = "widget:<type>" (stable, locale-independent).
//  - Modals:              PrimeReact `Dialog` with `showHeader={false}`; the
//                         rich head lives in `.modal__head` / `.modal__title`.
//                         We scope by `.p-dialog` + `.modal__title` text rather
//                         than an accessible name (the dialog has none).
//  - Catalog names:       `DASHBOARD_CATALOG` names are NOT i18n'd (English
//                         "Beneficiaries", "Documents", …), so the AddWidget
//                         search filter is asserted with a stable English term.
//  - Localized chrome:    matched via the `es` default-locale strings below,
//                         with regexes kept tolerant where practical.
//
// Each test re-navigates in beforeEach and is written to be idempotent: created
// dashboards are deleted at the end of their own test; widget add/duplicate/
// delete net out where practical. We never delete the default dashboard.

import { expect, test, type Locator, type Page } from '@playwright/test';

// ─── Default-locale (es) strings the module renders ──────────────────────────
const TXT = {
  title: 'Panel',
  modeView: 'Ver',
  modeEdit: 'Editar',
  addWidgetButton: 'Añadir widget',
  addWidgetModalTitle: 'Añadir un widget',
  searchPlaceholder: 'Buscar widgets…',
  savingPattern: /Guardando|Guardad/i, // "Guardando…" → "Guardado"
  savedPattern: /Guardado/i,
  menuConfigure: 'Configurar',
  menuDuplicate: 'Duplicar',
  menuDelete: 'Eliminar',
  menuSize: 'Tamaño',
  widgetMenuLabel: 'Opciones del widget',
  widgetConfigTitle: 'Configurar widget',
  titleField: 'Título',
  save: 'Guardar',
  removeWidgetTitle: 'Quitar widget',
  removeWidgetConfirm: 'Quitar',
  createTabTooltip: 'Crear panel',
  createDashTitle: 'Crear panel',
  createDashButton: 'Crear panel',
  nameField: 'Nombre',
  deleteDashTitle: 'Eliminar panel',
  deleteConfirm: 'Eliminar',
  gotIt: 'Entendido',
  aiTitle: 'Crea un widget con IA',
  aiGenerate: 'Generar',
  aiAdd: 'Añadir widget',
  aiAddAndShare: 'Añadir y compartir widget',
  defaultTag: 'Predeterminado',
} as const;

// A catalog widget name (NOT translated) we can rely on across locales.
const CATALOG_NAME = 'Beneficiaries';
const CATALOG_TYPE_SELECTOR = '[data-screen-label="widget:kpi.beneficiaries"]';

/** Navigate to `/` and wait for the builder shell + at least one widget card. */
async function gotoBuilder(page: Page): Promise<void> {
  await page.goto('/');
  await expect(page).toHaveURL(/\/$/);
  await expect(page.locator('.dashb')).toBeVisible({ timeout: 15_000 });
  // The auto-provisioned default dashboard renders ≥1 widget card.
  await expect(page.locator('.dashb .widget').first()).toBeVisible({ timeout: 15_000 });
}

/** The mode SelectButton renders its options as clickable buttons (text). */
async function setMode(page: Page, mode: 'view' | 'edit'): Promise<void> {
  const label = mode === 'edit' ? TXT.modeEdit : TXT.modeView;
  await page.locator('.page-head__actions').getByText(label, { exact: true }).click();
}

/** Count widget cards currently in the grid. */
function widgetCards(page: Page): Locator {
  return page.locator('.dashb .grid .widget');
}

/** The currently-open builder modal (PrimeReact Dialog, header hidden). */
function openDialog(page: Page): Locator {
  return page.locator('.p-dialog').filter({ has: page.locator('.modal__head, .modal__body') });
}

/** Open a widget card's kebab menu (edit mode only) and return the popup menu. */
async function openWidgetMenu(page: Page, card: Locator): Promise<Locator> {
  await card.getByRole('button', { name: TXT.widgetMenuLabel }).click();
  const menu = page.locator('.widget-menu.dashb-menu').last();
  await expect(menu).toBeVisible();
  return menu;
}

test.describe('Dashboard Builder — default render', () => {
  test('lands on / and renders the auto-provisioned default dashboard', async ({ page }) => {
    await gotoBuilder(page);
    await expect(page.locator('.dashb')).toHaveAttribute('data-screen-label', /Dashboard/);
    await expect(page.getByRole('heading', { name: TXT.title, level: 1 })).toBeVisible();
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
      page.locator('.page-head__actions').getByRole('button', { name: TXT.addWidgetButton }),
    ).toHaveCount(0);
  });
});

test.describe('Dashboard Builder — widget catalog & autosave', () => {
  test('edit mode reveals Add widget; the catalog opens, filters, and adds a widget', async ({
    page,
  }) => {
    await gotoBuilder(page);
    await setMode(page, 'edit');

    const addBtn = page
      .locator('.page-head__actions')
      .getByRole('button', { name: TXT.addWidgetButton });
    await expect(addBtn).toBeVisible();
    await addBtn.click();

    const dialog = openDialog(page);
    await expect(dialog.locator('.modal__title', { hasText: TXT.addWidgetModalTitle })).toBeVisible();

    // Search filters the (non-translated) catalog by name.
    const search = dialog.getByPlaceholder(TXT.searchPlaceholder);
    await search.fill('Documents');
    await expect(dialog.locator('.cat-card', { hasText: 'Documents' })).toBeVisible();
    await expect(dialog.locator('.cat-card', { hasText: CATALOG_NAME })).toHaveCount(0);

    // Add a Documents widget by clicking its (non-added) catalog card.
    const before = await widgetCards(page).count();
    await dialog.locator('.cat-card', { hasText: 'Documents' }).first().click();

    // Modal closes and the widget appears in the grid.
    await expect(dialog).toBeHidden();
    await expect
      .poll(async () => widgetCards(page).count())
      .toBeGreaterThan(before);
    await expect(
      page.locator('.dashb [data-screen-label="widget:kpi.documents"]').first(),
    ).toBeVisible();

    // Autosave indicator transitions to a "saved" terminal state (tolerant of
    // timing — it may flash "Guardando…" then "Guardado").
    const autosave = page.locator('.page-head__actions .autosave');
    await expect(autosave).toContainText(TXT.savedPattern, { timeout: 15_000 });
  });

  test('configuring a widget updates its title', async ({ page }) => {
    await gotoBuilder(page);
    await setMode(page, 'edit');

    const card = page.locator(`.dashb ${CATALOG_TYPE_SELECTOR}`).first();
    await expect(card).toBeVisible();

    const menu = await openWidgetMenu(page, card);
    await menu.getByText(TXT.menuConfigure, { exact: true }).click();

    const dialog = openDialog(page);
    await expect(dialog.locator('.modal__title', { hasText: TXT.widgetConfigTitle })).toBeVisible();

    const newTitle = `Cfg ${Date.now()}`;
    const titleInput = dialog
      .locator('.field', { hasText: TXT.titleField })
      .getByRole('textbox')
      .first();
    await titleInput.fill(newTitle);
    await dialog.getByRole('button', { name: TXT.save }).click();

    await expect(dialog).toBeHidden();
    await expect(card.locator('.widget__title')).toHaveText(newTitle);
  });
});

test.describe('Dashboard Builder — widget lifecycle (duplicate / resize / delete)', () => {
  test('duplicate increases count, resize changes span class, delete decreases count', async ({
    page,
  }) => {
    await gotoBuilder(page);
    await setMode(page, 'edit');

    const card = page.locator(`.dashb ${CATALOG_TYPE_SELECTOR}`).first();
    await expect(card).toBeVisible();

    // ── Duplicate ──────────────────────────────────────────────────────────
    const allOfType = () => page.locator(`.dashb ${CATALOG_TYPE_SELECTOR}`);
    const beforeDup = await allOfType().count();
    let menu = await openWidgetMenu(page, card);
    await menu.getByText(TXT.menuDuplicate, { exact: true }).click();
    await expect.poll(async () => allOfType().count()).toBe(beforeDup + 1);

    // ── Resize via the menu's size SelectButton → span-N class changes ───────
    const target = allOfType().first();
    const spanBefore = await target.getAttribute('class');
    menu = await openWidgetMenu(page, target);
    // The size selector lives in the menu (`.menu-size`); pick a distinct size.
    // S→span-1, M→span-2, L→span-3 — choose the one the card is NOT currently.
    const wantLarger = /\bspan-1\b/.test(spanBefore ?? '');
    await menu.locator('.menu-size').getByText(wantLarger ? 'L' : 'S', { exact: true }).click();
    await expect
      .poll(async () => target.getAttribute('class'))
      .not.toBe(spanBefore);

    // ── Delete (confirm) decreases the count ────────────────────────────────
    const beforeDel = await allOfType().count();
    menu = await openWidgetMenu(page, allOfType().first());
    await menu.getByText(TXT.menuDelete, { exact: true }).click();

    const dialog = openDialog(page);
    await expect(dialog.locator('.modal__title', { hasText: TXT.removeWidgetTitle })).toBeVisible();
    await dialog.getByRole('button', { name: TXT.removeWidgetConfirm }).click();
    await expect(dialog).toBeHidden();
    await expect.poll(async () => allOfType().count()).toBe(beforeDel - 1);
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
    await tabs.getByRole('button', { name: TXT.createTabTooltip }).click();
    let dialog = openDialog(page);
    await expect(dialog.locator('.modal__title', { hasText: TXT.createDashTitle })).toBeVisible();
    await dialog
      .locator('.field', { hasText: TXT.nameField })
      .getByRole('textbox')
      .first()
      .fill(name);
    await dialog.getByRole('button', { name: TXT.createDashButton }).click();
    await expect(dialog).toBeHidden();

    // The new tab appears and becomes active.
    const newTab = tabs.locator('.dash-tab', { hasText: name });
    await expect(newTab).toBeVisible({ timeout: 15_000 });
    await expect(newTab).toHaveClass(/\bactive\b/);

    // ── Rename via double-click on the active tab name ──────────────────────
    const renamed = `${name} R`;
    await newTab.locator('.dash-tab__name').dblclick();
    const renameInput = newTab.locator('.dash-tab__rename');
    await expect(renameInput).toBeVisible();
    await renameInput.fill(renamed);
    await renameInput.press('Enter');
    await expect(tabs.locator('.dash-tab', { hasText: renamed })).toBeVisible({ timeout: 15_000 });

    // ── Assert the DEFAULT dashboard's delete is blocked ────────────────────
    const defaultTab = tabs.locator('.dash-tab', { hasText: TXT.defaultTag }).first();
    await defaultTab
      .getByRole('button', { name: /Opciones del panel/i })
      .click();
    const defaultMenu = page.locator('.dashb-menu').last();
    await expect(defaultMenu).toBeVisible();
    // The Delete item is rendered disabled (PrimeReact adds p-disabled).
    const deleteItem = defaultMenu
      .locator('.p-menuitem', { hasText: TXT.deleteConfirm })
      .first();
    await expect(deleteItem.locator('.p-menuitem-link')).toHaveClass(/p-disabled/);
    await page.keyboard.press('Escape');

    // ── Delete the NON-default dashboard we created (confirm) → cleanup ──────
    const liveTab = tabs.locator('.dash-tab', { hasText: renamed }).first();
    await liveTab.getByRole('button', { name: /Opciones del panel/i }).click();
    const liveMenu = page.locator('.dashb-menu').last();
    await expect(liveMenu).toBeVisible();
    await liveMenu.getByText(TXT.deleteConfirm, { exact: true }).click();

    dialog = openDialog(page);
    await expect(dialog.locator('.modal__title', { hasText: TXT.deleteDashTitle })).toBeVisible();
    await dialog.getByRole('button', { name: TXT.deleteConfirm }).click();
    await expect(dialog).toBeHidden();
    await expect(tabs.locator('.dash-tab', { hasText: renamed })).toHaveCount(0, {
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

    await page
      .locator('.page-head__actions')
      .getByRole('button', { name: TXT.addWidgetButton })
      .click();
    const addDialog = openDialog(page);
    await expect(addDialog.locator('.modal__title', { hasText: TXT.addWidgetModalTitle })).toBeVisible();

    // The AI banner CTA opens the AI Widget Studio modal.
    await addDialog.locator('.ai-banner').click();
    const aiDialog = page.locator('.p-dialog').filter({ has: page.locator('.ai-prompt') });
    await expect(aiDialog.locator('.modal__title', { hasText: TXT.aiTitle })).toBeVisible();

    // Describe a widget and generate (heuristic fallback, no network needed).
    await aiDialog.locator('.ai-prompt').fill('Overdue forms by office');
    await aiDialog.getByRole('button', { name: new RegExp(`^${TXT.aiGenerate}`) }).click();

    // The generated live preview appears.
    await expect(aiDialog.locator('.ai-result')).toBeVisible({ timeout: 15_000 });

    const before = await widgetCards(page).count();
    // Add (label is "Añadir widget" or "Añadir y compartir widget" depending on
    // the share checkbox; match either).
    await aiDialog
      .getByRole('button', { name: new RegExp(`${TXT.aiAdd}|${TXT.aiAddAndShare}`) })
      .click();
    await expect(aiDialog).toBeHidden();

    // A custom (AI) widget appears in the grid.
    await expect.poll(async () => widgetCards(page).count()).toBeGreaterThan(before);
    await expect(
      page.locator('.dashb [data-screen-label="widget:custom"]').first(),
    ).toBeVisible({ timeout: 15_000 });
  });
});
