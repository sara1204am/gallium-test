import { test, expect } from '@playwright/test';
import { PDFDocument } from 'pdf-lib';

// E2E — native inline signature happy path (Phase 5 of the native-signature design,
// docs/superpowers/specs/2026-06-09-native-signature-design.md §15).
//
// Replaces the removed DocuSeal flow. Everything that would touch the network,
// MinIO, the PKI signer or a real generation is mocked via `page.route()` — same
// deterministic approach as reports-document-import.spec.ts. The flow under test
// is the CLIENT orchestration: useReport (slug → generate → download) →
// ReportButton's signature gate → InlineSignPanel (pdf.js render + typed capture)
// → POST /sign → signed state. The server embed/sign + verifier have their own
// unit/integration tests.
//
// We drive the real `/beneficiaries` page because it renders a <ReportButton
// reportSlug="roster-beneficiarios-oficina" /> in its title row.
//
// Prereqs (handled by the e2e harness): docker compose up + db:seed; the `e2e`
// project applies the admin storageState from auth.setup.ts. The PDF served to
// pdf.js is a real, valid single-page document built with pdf-lib so the in-browser
// render is deterministic (no hand-rolled byte offsets).
//
// Known runtime risk (see verification doc): the pdf.js worker is bundled by Next
// via `new URL('pdfjs-dist/build/pdf.worker.min.mjs', import.meta.url)`. If that
// bundling regresses, the panel can hang in its 'loading' phase. Tag this spec
// @flaky if that proves unstable in headless CI; it is left untagged for now.

const REPORT_ID = 'e2e-rep-1';
// A presigned-style URL the InlineSignPanel will `fetch()` for the unsigned PDF
// bytes; intercepted below so no real storage is hit.
const UNSIGNED_PDF_URL = 'https://e2e-storage.local/unsigned.pdf';
const SIGNED_PDF_URL = 'https://e2e-storage.local/signed.pdf';

// GET /api/reports/signature/[id] response — an unsigned report WITH a resolved
// field area, which is exactly what opens the inline panel.
const SIGNATURE_STATUS = {
  status: 'none',
  signed: false,
  provider: 'native',
  area: { x: 0.1, y: 0.8, w: 0.3, h: 0.08, page: 1 },
};

test.describe('Reports — native inline signature', () => {
  let pdfBytes: Buffer;

  test.beforeAll(async () => {
    // A real, valid 1-page PDF so pdf.js renders deterministically.
    const doc = await PDFDocument.create();
    doc.addPage([612, 792]);
    pdfBytes = Buffer.from(await doc.save());
  });

  test('generate (roster) → inline sign panel → type → sign → signed', async ({ page }) => {
    let signCalls = 0;

    // Anchored regexes so the base /signature/[id] route does not swallow /sign,
    // and /generate is not matched by anything broader.
    await page.route(/\/api\/reports\/by-slug\//, (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ templateId: 'e2e-tpl-1' }),
      }),
    );

    await page.route(/\/api\/reports\/generate$/, (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        // Shape useReport's frontend branch needs to reach status==='done':
        // engine 'frontend' + a generatedReportId (then it fetches /download).
        body: JSON.stringify({ generatedReportId: REPORT_ID, engine: 'frontend' }),
      }),
    );

    await page.route(new RegExp(`/api/reports/download/${REPORT_ID}$`), (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ downloadUrl: UNSIGNED_PDF_URL }),
      }),
    );

    // Status (no /sign) — returns the unsigned field area.
    await page.route(new RegExp(`/api/reports/signature/${REPORT_ID}$`), (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(SIGNATURE_STATUS),
      }),
    );

    // The native sign endpoint — returns the signed hash + a download URL.
    await page.route(new RegExp(`/api/reports/signature/${REPORT_ID}/sign$`), (route) => {
      signCalls += 1;
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ hash: 'a'.repeat(64), downloadUrl: SIGNED_PDF_URL }),
      });
    });

    // The actual PDF bytes pdf.js fetches from the presigned URL.
    await page.route(UNSIGNED_PDF_URL, (route) =>
      route.fulfill({ status: 200, contentType: 'application/pdf', body: pdfBytes }),
    );

    await page.goto('/beneficiaries');

    // Trigger generation from the roster ReportButton.
    await page.getByRole('button', { name: 'Export roster' }).click();

    // The InlineSignPanel opens once the signature gate sees area && !signed.
    await expect(page.getByRole('heading', { name: 'Sign report' })).toBeVisible({ timeout: 15_000 });

    // pdf.js finished rendering when the capture UI (signer name + tabs) shows.
    const nameInput = page.getByLabel('Signer name');
    await expect(nameInput).toBeVisible({ timeout: 15_000 });
    await expect(page.getByRole('tab', { name: 'Draw' })).toBeVisible();
    await expect(page.getByRole('tab', { name: 'Type' })).toBeVisible();

    // Fill the signer name, switch to the deterministic Type tab (drawing on a
    // canvas is unreliable in headless) — TypedSignature emits a PNG data URL
    // from the name, which enables the Sign button.
    await nameInput.fill('Jane Signer');
    await page.getByRole('tab', { name: 'Type' }).click();

    const signBtn = page.getByRole('button', { name: 'Sign', exact: true });
    await expect(signBtn).toBeEnabled();

    // On success ReportButton's onSigned closes the dialog and surfaces the signed
    // PDF via window.open — capture that instead of racing the dialog's transient
    // signed state (which unmounts as the dialog closes in the same render).
    await page.evaluate(() => {
      (window as unknown as { __openedUrl?: string }).__openedUrl = undefined;
      window.open = ((url?: string | URL) => {
        (window as unknown as { __openedUrl?: string }).__openedUrl = String(url);
        return null;
      }) as typeof window.open;
    });

    await signBtn.click();

    // The native sign endpoint was hit exactly once...
    await expect.poll(() => signCalls).toBe(1);
    // ...and the signed PDF URL was surfaced to the user.
    await expect
      .poll(() => page.evaluate(() => (window as unknown as { __openedUrl?: string }).__openedUrl))
      .toBe(SIGNED_PDF_URL);
  });
});
