// Visual-regression matrix for the Dashboard Builder (home page at `/`).
//
// Baselines are generated against the live app — the orchestrator runs:
//   E2E_BASE_URL=http://localhost:3650 pnpm exec playwright test \
//     dashboard-builder-visual --update-snapshots
// CI then diffs at the central thresholds in playwright.config.ts
// (threshold 0.1, maxDiffPixelRatio 0.01, animations 'disabled'). Those options
// are inherited from `expect.toHaveScreenshot` in the config; we additionally
// pass `animations: 'disabled'` explicitly per the deliverable contract and
// `mask` the volatile regions below.
//
// Determinism / masking:
//  - `.autosave`            — the autosave indicator flips idle→saving→saved.
//  - `canvas`               — Chart.js widgets render to <canvas> (anti-aliased,
//                             non-deterministic across runs/GPUs).
//  - `.ai-banner__orb`,
//    `.ai-gen__orb`         — the AI "orb" pulses (gradient/animation).
//  - notification badges,
//    relative timestamps     — masked defensively via shared selectors.
//
// Animations are frozen by the config (`animations: 'disabled'`) + the
// `settleForSnapshot` reduced-motion + fonts.ready gate.

import { expect, test, type Locator, type Page } from '@playwright/test';
import { settleForSnapshot } from './_helpers/visual';

// ─── Locale-robust matchers (the seed user may render in en or es) ───────────
const TXT = {
  modeView: /^(Ver|View)$/,
  modeEdit: /^(Editar|Edit)$/,
  addWidgetButton: /^(Añadir widget|Add widget)$/,
  addWidgetModalTitle: /(Añadir un widget|Add a widget)/,
  widgetConfigTitle: /(Configurar widget|Configure widget)/,
  menuConfigure: /^(Configurar|Configure)$/,
  widgetMenuLabel: /(Opciones del widget|Widget options)/,
} as const;

const DESKTOP = { width: 1440, height: 900 } as const;
const MOBILE = { width: 390, height: 844 } as const;

const SNAP = {
  threshold: 0.1,
  maxDiffPixelRatio: 0.01,
  animations: 'disabled',
} as const;

/** Volatile regions masked in every dashboard capture. */
function dashMask(page: Page): Locator[] {
  return [
    page.locator('.autosave'),
    page.locator('.dashb canvas'),
    page.locator('.notif-badge, [data-screen-label="notification-badge"]'),
    page.locator('.rel-time, time'),
  ];
}

/** Volatile regions inside the AddWidget modal (AI orb + preview canvases). */
function modalMask(page: Page): Locator[] {
  return [
    page.locator('.ai-banner__orb'),
    page.locator('.ai-gen__orb'),
    page.locator('canvas'),
  ];
}

async function gotoBuilder(page: Page): Promise<void> {
  await page.goto('/');
  await expect(page.locator('.dashb')).toBeVisible({ timeout: 15_000 });
  await expect(page.locator('.dashb .widget').first()).toBeVisible({ timeout: 15_000 });
}

async function setMode(page: Page, mode: 'view' | 'edit'): Promise<void> {
  const label = mode === 'edit' ? TXT.modeEdit : TXT.modeView;
  await page.locator('.page-head__actions').getByText(label, { exact: true }).click();
}

function openDialog(page: Page): Locator {
  return page.locator('.p-dialog').filter({ has: page.locator('.modal__head, .modal__body') });
}

test.describe('Dashboard Builder — visual (desktop)', () => {
  test.use({ viewport: DESKTOP });

  test('default dashboard — view mode', async ({ page }) => {
    await gotoBuilder(page);
    await setMode(page, 'view');
    await settleForSnapshot(page);
    await expect(page.locator('.dashb')).toHaveScreenshot('dashboard-view-desktop.png', {
      ...SNAP,
      mask: dashMask(page),
    });
  });

  test('default dashboard — edit mode', async ({ page }) => {
    await gotoBuilder(page);
    await setMode(page, 'edit');
    // Wait for the edit-only Add-widget action to settle the head layout.
    await expect(
      page.locator('.page-head__actions').getByRole('button', { name: TXT.addWidgetButton }),
    ).toBeVisible();
    await settleForSnapshot(page);
    await expect(page.locator('.dashb')).toHaveScreenshot('dashboard-edit-desktop.png', {
      ...SNAP,
      mask: dashMask(page),
    });
  });

  test('AddWidgetModal — open', async ({ page }) => {
    await gotoBuilder(page);
    await setMode(page, 'edit');
    await page
      .locator('.page-head__actions')
      .getByRole('button', { name: TXT.addWidgetButton })
      .click();
    const dialog = openDialog(page);
    await expect(dialog.locator('.modal__title', { hasText: TXT.addWidgetModalTitle })).toBeVisible();
    await settleForSnapshot(page);
    await expect(dialog).toHaveScreenshot('add-widget-modal-desktop.png', {
      ...SNAP,
      mask: modalMask(page),
    });
  });

  test('WidgetConfigModal — open', async ({ page }) => {
    await gotoBuilder(page);
    await setMode(page, 'edit');
    const card = page.locator('.dashb [data-screen-label="widget:kpi.beneficiaries"]').first();
    await expect(card).toBeVisible();
    await card.getByRole('button', { name: TXT.widgetMenuLabel }).click();
    const menu = page.locator('.widget-menu.dashb-menu').last();
    await expect(menu).toBeVisible();
    await menu.getByText(TXT.menuConfigure, { exact: true }).click();
    const dialog = openDialog(page);
    await expect(dialog.locator('.modal__title', { hasText: TXT.widgetConfigTitle })).toBeVisible();
    await settleForSnapshot(page);
    await expect(dialog).toHaveScreenshot('widget-config-modal-desktop.png', {
      ...SNAP,
      mask: modalMask(page),
    });
  });
});

test.describe('Dashboard Builder — visual (mobile)', () => {
  test.use({ viewport: MOBILE });

  test('default dashboard — mobile view-only (single column)', async ({ page }) => {
    await gotoBuilder(page);
    // Mobile forces view-only: a banner shows and the grid is single-column.
    await expect(page.locator('.dashb .gbanner')).toBeVisible();
    await settleForSnapshot(page);
    await expect(page.locator('.dashb')).toHaveScreenshot('dashboard-mobile-viewonly.png', {
      ...SNAP,
      mask: dashMask(page),
    });
  });
});
