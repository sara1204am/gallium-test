import { test, expect } from '@playwright/test';

// Route-mocked E2E for the DocuSeal external signature flow.
//
// This test verifies the full generate → signature-status contract from the
// templates list using the "Generate" button. The "Generate" button in
// TemplatesTable opens GenerateReportDialog (useReport), which — once a finished
// report reports a pending external signature — renders DocusealSignatureModal.
//
// Route-mocked contract (invariant across refactors):
//   generate   → { jobId, generatedReportId, engine:'backend' }
//   status     → { status:'done', progress:100, error:null }
//   download   → { downloadUrl, expiresInSeconds }
//   signature  → pending (first poll) → signed + download URLs (subsequent polls)
//
// Assertions are REAL (no silent guards): the modal MUST open in the pending
// state, then flip to "Signed" with a "Download signed PDF" button once the
// signature poll returns signed.
//
// Prerequisites (per .claude/rules/testing.md E2E):
//   docker compose up -d && pnpm --filter @ga10/web db:seed && pnpm dev
//   (auth handled by the `e2e` project in playwright.config.ts using
//    e2e/.auth/admin.json from auth.setup.ts)

test.describe('Reports — DocuSeal signature (route-mocked)', () => {
  test('modal appears pending then flips to signed with downloads', async ({ page }) => {
    const reportId = 'gr-e2e-1';

    // ── Route mocks ──────────────────────────────────────────────────────────
    // Mock the full generate → status → download → signature poll chain so no
    // real worker or DocuSeal service is needed.
    let generateCalls = 0;
    await page.route('**/api/reports/generate', (r) => {
      generateCalls += 1;
      return r.fulfill({ json: { jobId: 'job1', generatedReportId: reportId, engine: 'backend' } });
    });
    await page.route('**/api/reports/status/**', (r) =>
      r.fulfill({ json: { status: 'done', progress: 100, error: null } }),
    );
    await page.route('**/api/reports/download/**', (r) =>
      r.fulfill({ json: { downloadUrl: 'about:blank', expiresInSeconds: 300 } }),
    );

    // Signature endpoint: the first poll (GenerateReportDialog's one-shot check
    // after generate completes) returns pending → opens the modal. Subsequent
    // polls (the modal's own refresh loop) return signed + download URLs.
    let signaturePollCount = 0;
    await page.route(`**/api/reports/signature/${reportId}`, (r) => {
      signaturePollCount += 1;
      if (signaturePollCount <= 1) {
        return r.fulfill({ json: { status: 'pending', signUrl: 'about:blank' } });
      }
      return r.fulfill({
        json: {
          status: 'signed',
          signUrl: 'about:blank',
          signedDownloadUrl: 'about:blank',
          auditDownloadUrl: 'about:blank',
        },
      });
    });

    // ── Navigation ───────────────────────────────────────────────────────────
    // Navigate to the templates list and open the Generate dialog for the first
    // available template. The "Generate" button in TemplatesTable opens
    // GenerateReportDialog which uses useReport → /api/reports/generate.
    await page.goto('/reports/templates');
    await expect(page.locator('body')).toBeVisible();

    // Click the "Generate" button for the first template row
    // (TemplatesTable.tsx → reports.templates.generate i18n key = "Generate").
    const generateBtn = page.getByRole('button', { name: /^Generate$|^Generar$/i }).first();
    await expect(generateBtn).toBeVisible({ timeout: 15_000 });
    await generateBtn.click();

    // GenerateReportDialog opens — its header is reports.generate.title
    // ("Generate report"). The run button inside it is reports.generate.run,
    // whose English label is also "Generate" — so scope the lookup to the dialog.
    const dialog = page.getByRole('dialog', { name: /Generate report|Generar reporte/i });
    await expect(dialog).toBeVisible({ timeout: 10_000 });
    const runBtn = dialog.getByRole('button', { name: /^Generate$|^Generar$/i }).last();
    await expect(runBtn).toBeEnabled({ timeout: 10_000 });
    await runBtn.click();

    // Generate endpoint must be hit exactly once.
    await expect.poll(() => generateCalls, { timeout: 10_000 }).toBe(1);

    // ── Signature modal assertions (REAL) ────────────────────────────────────
    // i18n: reports.docuseal.modalTitle = "Sign report".
    await expect(page.getByText(/Sign report|Firmar reporte/i).first()).toBeVisible({ timeout: 15_000 });

    // The modal polls signature status; the next poll returns signed.
    // i18n: reports.docuseal.statusSigned = "Signed".
    await expect(page.getByText(/^Signed$|^Firmado$/i).first()).toBeVisible({ timeout: 20_000 });

    // i18n: reports.docuseal.downloadSigned = "Download signed PDF".
    await expect(
      page.getByRole('button', { name: /Download signed PDF|Descargar PDF firmado/i }),
    ).toBeVisible({ timeout: 5_000 });

    // Contract guard: generate fired once; signature was polled at least twice
    // (one-shot check returning pending, then the modal poll returning signed).
    expect(generateCalls).toBe(1);
    expect(signaturePollCount).toBeGreaterThanOrEqual(2);
  });
});
