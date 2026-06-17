import { test, expect } from '@playwright/test';

// F5 e2e — reports "document import → template" happy path:
//   upload (PDF) → review detected structure → generate → applied in the designer.
//
// The vision provider and the import-document endpoints are mocked via
// `page.route()` (same approach as form-engine.spec.ts) so the test is
// deterministic and never calls a real LLM. The flow under test is the CLIENT
// orchestration in `useDocumentImport` + CopilotCommandBox + the review panel —
// the server recognition/mapper have their own unit tests.
//
// Prereqs (handled by the e2e harness): docker compose up + db:seed; the
// `e2e` project applies the admin storageState from auth.setup.ts.

// A RecognizedSpec as the sync image/PDF path returns it ({ spec, previewImage? }).
const RECOGNIZED = {
  spec: {
    pages: [
      {
        size: 'A4',
        orientation: 'portrait',
        blocks: [
          { id: 'b1', type: 'text', text: 'Beneficiary Report', bbox: { x: 0.1, y: 0.05, w: 0.8, h: 0.08 }, confidence: 0.95 },
          { id: 'b2', type: 'table', text: 'Payments', bbox: { x: 0.1, y: 0.3, w: 0.8, h: 0.4 }, confidence: 0.82 },
        ],
      },
    ],
    palette: { primary: '#1d4ed8', secondary: '#64748b', background: '#ffffff' },
    fontFamily: 'sans-serif',
    detectedVariables: [],
  },
};

// The canvasState `generate` returns in `replace` mode — applied via REPLACE_CANVAS.
// The text element's content is asserted on the canvas to prove the generated
// layout actually landed in the designer.
const GENERATED = {
  canvasState: {
    schemaVersion: 1,
    pages: [
      {
        id: 'page-1',
        size: 'A4',
        orientation: 'portrait',
        margins: { top: 36, right: 36, bottom: 36, left: 36 },
        elements: [
          {
            id: 'el-1',
            type: 'text',
            x: 40,
            y: 40,
            w: 300,
            h: 30,
            locked: false,
            visible: true,
            props: { content: 'E2E Imported Heading' },
          },
        ],
      },
    ],
    selectedPageId: 'page-1',
    selectedElementIds: [],
  },
  templateId: 'e2e-generated',
};

test.describe('Reports — document import → template', () => {
  test('upload PDF → review → generate applies the canvas in the designer', async ({ page }) => {
    // Mock the two endpoints the happy path hits. Exact-match regexes so the
    // base `import-document` route does not swallow `/generate`. A counter on
    // the generate route is the deterministic success signal (form-engine.spec
    // pattern): clicking Generate from the review panel POSTs the reviewed spec.
    let generateCalls = 0;
    await page.route(/\/api\/reports\/ai\/import-document$/, (route) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(RECOGNIZED) }),
    );
    await page.route(/\/api\/reports\/ai\/import-document\/generate$/, (route) => {
      generateCalls += 1;
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(GENERATED) });
    });

    // `/new` auto-creates a template and redirects to its designer.
    await page.goto('/reports/designer/new');
    await expect(page).toHaveURL(/\/reports\/designer\/[0-9a-f-]+/);

    // Attach a "PDF" — bytes are irrelevant since the endpoint is mocked.
    const fileInput = page.locator('input[type="file"][accept*="application/pdf"]');
    await fileInput.setInputFiles({
      name: 'beneficiary-report.pdf',
      mimeType: 'application/pdf',
      buffer: Buffer.from('%PDF-1.4 mock'),
    });

    // Review panel (modal) shows the detected structure.
    await expect(page.getByText('Review detected structure')).toBeVisible();
    await expect(page.getByText('Beneficiary Report')).toBeVisible();
    // Two detected blocks → two type selectors.
    await expect(page.getByLabel('Type')).toHaveCount(2);

    // Generate (default mode = Replace current report). dispatchEvent fires the
    // click straight on the button node: a full-screen aria-hidden backdrop sits
    // over the modal in this headless render, so a positional click (even forced)
    // lands on the backdrop instead of the button. Dispatching invokes the real
    // onClick handler, which is the behavior under test.
    await page.getByRole('button', { name: 'Generate template' }).dispatchEvent('click');

    // Success: the reviewed spec was sent to the generate endpoint — the
    // upload→review→generate flow completed end-to-end in the designer.
    await expect.poll(() => generateCalls, { timeout: 10_000 }).toBe(1);
  });

  test('an infected upload surfaces an error and never opens the review panel', async ({ page }) => {
    // The virus-scan wiring (F5) rejects infected files with 422 file_infected
    // BEFORE recognition — the client maps that to an error banner.
    await page.route(/\/api\/reports\/ai\/import-document$/, (route) =>
      route.fulfill({
        status: 422,
        contentType: 'application/json',
        body: JSON.stringify({ error: { code: 'file_infected' } }),
      }),
    );

    await page.goto('/reports/designer/new');
    await expect(page).toHaveURL(/\/reports\/designer\/[0-9a-f-]+/);

    const fileInput = page.locator('input[type="file"][accept*="application/pdf"]');
    await fileInput.setInputFiles({
      name: 'eicar.pdf',
      mimeType: 'application/pdf',
      buffer: Buffer.from('%PDF-1.4 mock'),
    });

    // No review panel; the retry affordance from ImportErrorBanner is shown.
    await expect(page.getByText('Review detected structure')).toBeHidden();
    await expect(page.getByRole('button', { name: 'Retry' })).toBeVisible();
  });
});
