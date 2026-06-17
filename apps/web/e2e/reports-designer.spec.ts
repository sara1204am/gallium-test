import { test, expect } from '@playwright/test';

// E2E suite for the v2 Report Designer (the canvas authoring surface).
//
// This RESTORES the designer end-to-end coverage that the legacy
// `report-designer.spec.ts` provided before it was removed — that spec drove the
// v1 designer and mocked the now-deleted `/api/reports/definitions` routes, so it
// could not survive the v1→v2 rebuild. This file exercises the equivalent author
// lifecycle against the REAL v2 surface (`/reports/designer/[id]`, the
// `report_template_v2` model, the `saveCanvas`/`publishTemplate` server actions):
//
//   create → designer chrome renders → element palette → add element →
//   draft save (status round-trip) → publish (draft → published).
//
// Selectors are derived from the actual components: the palette items
// (ComponentPalette) carry their localized label + description, the toolbar
// (DesignerToolbar) exposes the save-status text, an icon-only save button
// (`pi pi-save`) and a text-labelled "Publish" button. Save/Publish are Next
// server actions (not interceptable XHR), so the assertions key off the UI state
// machine in DesignerWorkspace (saveStatus → "Saved", setIsPublished → "Published").
//
// Prereqs (handled by the e2e harness, per .claude/rules/testing.md):
//   docker compose up -d  &&  pnpm --filter @ga10/web db:seed  &&  pnpm dev
//   The `e2e` project applies the admin storageState (auth.setup.ts) — admin is
//   required so `report:template:publish` grants the Publish button (canPublish).

const DESIGNER_URL = /\/reports\/designer\/[0-9a-f-]+/;

// `/new` auto-creates a fresh template and redirects to its designer. Returns
// once the canvas chrome is interactive.
async function openNewDesigner(page: import('@playwright/test').Page) {
  await page.goto('/reports/designer/new');
  await expect(page).toHaveURL(DESIGNER_URL);
  // Palette header proves the workspace mounted (not just the route).
  await expect(page.getByText('Components', { exact: true })).toBeVisible({ timeout: 15_000 });
}

test.describe('Report Designer (v2) — author lifecycle', () => {
  test('creating a new template opens the designer with its chrome', async ({ page }) => {
    await openNewDesigner(page);

    // Toolbar save status + the icon-only save button are present.
    await expect(page.getByText('Saved', { exact: true }).first()).toBeVisible();
    await expect(page.locator('button:has(span.pi-save)')).toBeVisible();
  });

  test('the element palette exposes the report element types', async ({ page }) => {
    await openNewDesigner(page);

    // A representative set of the palette entries (ComponentPalette / ELEMENT_TYPES).
    for (const label of ['Text', 'Table', 'Chart', 'Image', 'QR code', 'Signature']) {
      await expect(page.getByText(label, { exact: true }).first()).toBeVisible();
    }
  });

  test('adding an element marks the draft unsaved, and saving persists it', async ({ page }) => {
    await openNewDesigner(page);

    // A freshly-loaded template starts "Saved".
    await expect(page.getByText('Saved', { exact: true }).first()).toBeVisible();

    // Click the Text palette item — its unique description is the most stable
    // handle; the click bubbles to the item's ADD_ELEMENT onClick.
    await page.getByText('Static text or bound to a field').click();

    // The canvas diverged from the saved snapshot → status flips to "Unsaved".
    await expect(page.getByText('Unsaved', { exact: true }).first()).toBeVisible({ timeout: 10_000 });

    // Save (Ctrl+S equivalent) runs the saveCanvas server action.
    await page.locator('button:has(span.pi-save)').click();

    // On success DesignerWorkspace sets saveStatus back to "Saved".
    await expect(page.getByText('Saved', { exact: true }).first()).toBeVisible({ timeout: 15_000 });
    // And no error toast surfaced.
    await expect(page.getByText(/Application error|Internal Server Error|500/i)).toHaveCount(0);
  });

  test('publishing a clean draft moves it to the published state', async ({ page }) => {
    // A blank, just-created template has no lint errors, so the client lint gate
    // (DesignerWorkspace.handlePublish) lets the publish through. handlePublish
    // also auto-saves the draft before snapshotting, so no explicit save first.
    await openNewDesigner(page);

    // Admin storageState ⇒ canPublish ⇒ the text-labelled Publish button renders.
    const publishBtn = page.getByRole('button', { name: 'Publish', exact: true });
    await expect(publishBtn).toBeVisible();
    await publishBtn.click();

    // publishTemplate snapshots a version and the workspace flips to isPublished:
    // the "Published" badge replaces the Publish button.
    await expect(page.getByText('Published', { exact: true }).first()).toBeVisible({ timeout: 20_000 });
  });
});
