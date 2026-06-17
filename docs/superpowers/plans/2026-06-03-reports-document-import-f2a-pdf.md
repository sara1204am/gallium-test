# Importar documento → plantilla editable (F2a: PDF, rasterizar→visión, síncrono web) — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Aceptar PDF en la ruta `import-document`: rasterizar la primera página a PNG **en la web** (síncrono) con `pdfjs-dist` + `@napi-rs/canvas`, y reutilizar **sin cambios** el camino de visión de F1 (`recognizeImageToSpec` → `runVision` → `RecognizedSpec`) y todo el flujo de revisión/generación.

**Architecture:** Alineado al brief §19.1 ("PDF → primera página como PNG → `runVision`"). La visión SIEMPRE corre en web (provider-policy + `ai_prompt_log`, §19-compliant) — F2a NO añade un camino de IA nuevo, solo añade el rasterizado de PDF delante del camino de imagen existente. Síncrono en la ruta web (apps/web es un proceso Node de larga duración, sin timeout serverless, igual que la imagen en F1). Sin worker, sin migración Prisma, sin WebSocket.

**Tech Stack:** Next.js 15 route handler (runtime nodejs), `pdfjs-dist` (legacy Node build, render) + `@napi-rs/canvas` (canvas nativo con binarios precompilados) — ambas net-new en apps/web; `file-type` v16 (`fromBuffer`); Zod (`recognizedSpecSchema` de `@ga10/shared`); Vitest. Fixture de test generado con `pdf-lib` (ya en apps/web).

**Alcance:** SOLO PDF, **primera página** (literal del brief §19.1), síncrono. Reusa toda la maquinaria de F1 (panel, hook, generate route, mapper, schema, vision recognizer). NO incluye DOCX (eso es F2b: worker + LibreOffice). NO incluye multipágina (rasterizar+visión por página + merge → mejora posterior). NO toca apps/worker, NO añade tabla Prisma, NO añade WebSocket.

---

## Contratos verificados (anclas)

- F1 vision path (reusar tal cual): `recognizeImageToSpec(ctx: RequestContext, imageBase64: string, mimeType: string) → Promise<RecognizedSpec>` en `apps/web/src/server/services/report-import.service.ts` — llama `recognizeTemplate` (vía `runVision`, provider-policy + `ai_prompt_log`) y **normaliza los ids de bloque** (`p{pi}b{bi}`). Devuelve `RecognizedSpec` (de `@ga10/shared`).
- Ruta actual: `apps/web/src/app/api/reports/ai/import-document/route.ts` — `handleImportDocument({req,ctx,claims})`, `IMAGE/ALLOWED_MIME` solo imagen, valida magic-bytes con `fromBuffer` (file-type v16), `MAX_SIZE_BYTES = 10MB`, dispatch a `recognizeImageToSpec`, `POST = withAuth(..., { csrf:true, roles:[] })` + rate-limit `reports:ai:import`.
- `file-type` v16.5.4 `fromBuffer(buffer)`: PDF → `{ ext:'pdf', mime:'application/pdf' }` (fiable).
- `pdfjs-dist` (net-new): `await import('pdfjs-dist/legacy/build/pdf.mjs')`; `getDocument({ data: Uint8Array, useWorkerFetch:false, isEvalSupported:false }).promise`; `doc.numPages`; `doc.getPage(1)`; `page.getViewport({scale})`; `page.render({ canvasContext, viewport }).promise`. La legacy build es la Node-safe. Añadir a `serverExternalPackages` en `next.config.ts` (actualmente `['jsdom','isomorphic-dompurify','bullmq','@anthropic-ai/sdk']`).
- `@napi-rs/canvas` (net-new): `createCanvas(w,h)`, `canvas.getContext('2d')`, `canvas.toBuffer('image/png') → Buffer`. Exporta `DOMMatrix`, `Path2D`, `ImageData` (pdfjs Node los necesita como globals).

---

## File Structure

**Crear:**
- `apps/web/src/server/reports/import/rasterize-pdf.ts` — buffer PDF → PNG de la 1ª página (+ pageCount) vía pdfjs + @napi-rs/canvas.
- `apps/web/src/server/reports/import/rasterize-pdf.test.ts` — fixture pdf-lib → PNG válido.

**Modificar:**
- `apps/web/package.json` — deps `pdfjs-dist`, `@napi-rs/canvas`.
- `apps/web/next.config.ts` — `serverExternalPackages` += `'pdfjs-dist'`, `'@napi-rs/canvas'`.
- `apps/web/src/server/services/report-import.service.ts` — añadir `recognizePdfToSpec(ctx, buffer)` (rasteriza → `recognizeImageToSpec`) (+test).
- `apps/web/src/app/api/reports/ai/import-document/route.ts` — aceptar `application/pdf` → `recognizePdfToSpec` (+test).
- `apps/web/src/components/reports/designer/copilot/CopilotCommandBox.tsx` — `accept` del file input += `application/pdf`.

---

## Task 1: Deps + next.config

**Files:**
- Modify: `apps/web/package.json`
- Modify: `apps/web/next.config.ts`

- [ ] **Step 1: Añadir dependencias**

Run: `$env:TEMP='D:\Temp'; $env:TMP='D:\Temp'; pnpm --filter @ga10/web add pdfjs-dist @napi-rs/canvas`
Expected: ambas aparecen en `apps/web/package.json` dependencies.

- [ ] **Step 2: Externalizar en next.config**

In `apps/web/next.config.ts`, add `'pdfjs-dist'` and `'@napi-rs/canvas'` to the `serverExternalPackages` array (do not remove existing entries):

```ts
  serverExternalPackages: ['jsdom', 'isomorphic-dompurify', 'bullmq', '@anthropic-ai/sdk', 'pdfjs-dist', '@napi-rs/canvas'],
```

- [ ] **Step 3: Typecheck**

Run: `$env:TEMP='D:\Temp'; $env:TMP='D:\Temp'; pnpm --filter @ga10/web exec tsc --noEmit`
Expected: 0 errores (las deps aún no se importan).

- [ ] **Step 4: Commit**

```bash
git add apps/web/package.json apps/web/next.config.ts pnpm-lock.yaml
git commit -m "build(reports): add pdfjs-dist + @napi-rs/canvas to web for PDF rasterization"
```
(Si `pnpm-lock.yaml` está gitignored, commitea solo los dos archivos.)

---

## Task 2: Rasterizado de PDF (`rasterize-pdf.ts`) — TAREA DE RIESGO

> **Nota para el implementer:** renderizar pdfjs en Node con un canvas nativo es la parte
> más frágil (puede requerir exponer globals `DOMMatrix`/`Path2D`/`ImageData`, o pasar un
> `canvasFactory`). El código de abajo es la forma canónica; si `page.render` falla, AJUSTA
> el wiring (globals / canvasFactory / `.js` vs `.mjs`) hasta que el test produzca un PNG
> válido, y REPORTA qué hiciste. Si te trabas tras varios intentos, reporta BLOCKED.

**Files:**
- Create: `apps/web/src/server/reports/import/rasterize-pdf.ts`
- Create: `apps/web/src/server/reports/import/rasterize-pdf.test.ts`

- [ ] **Step 1: Escribir el test que falla**

Create `apps/web/src/server/reports/import/rasterize-pdf.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { PDFDocument, StandardFonts } from 'pdf-lib';
import { rasterizePdfFirstPage } from './rasterize-pdf';

async function makePdf(pages = 1): Promise<Buffer> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  for (let i = 0; i < pages; i++) {
    const page = doc.addPage([595, 842]);
    page.drawText(`Pagina ${i + 1} — Informe`, { x: 60, y: 760, size: 20, font });
  }
  return Buffer.from(await doc.save());
}

describe('rasterizePdfFirstPage', () => {
  it('rasterizes the first page to a valid PNG buffer', async () => {
    const { firstPagePng, pageCount } = await rasterizePdfFirstPage(await makePdf(1));
    expect(pageCount).toBe(1);
    // PNG magic bytes 89 50 4E 47
    expect(firstPagePng[0]).toBe(0x89);
    expect(firstPagePng[1]).toBe(0x50);
    expect(firstPagePng[2]).toBe(0x4e);
    expect(firstPagePng[3]).toBe(0x47);
    expect(firstPagePng.length).toBeGreaterThan(1000);
  });

  it('reports the total page count of a multi-page PDF', async () => {
    const { pageCount } = await rasterizePdfFirstPage(await makePdf(3));
    expect(pageCount).toBe(3);
  });
});
```

- [ ] **Step 2: Correr y ver que falla**

Run: `$env:TEMP='D:\Temp'; $env:TMP='D:\Temp'; pnpm --filter @ga10/web test src/server/reports/import/rasterize-pdf.test.ts`
Expected: FAIL — module not found.

- [ ] **Step 3: Implementar el rasterizado**

Create `apps/web/src/server/reports/import/rasterize-pdf.ts`:

```ts
// PDF first-page rasterization for the §19 vision path: render the first page to
// a PNG with pdfjs-dist (legacy Node build) + @napi-rs/canvas, so the existing
// image-recognition path (runVision) can consume it. No text extraction.
import { createCanvas, DOMMatrix, Path2D, ImageData } from '@napi-rs/canvas';

// pdfjs (Node) expects a few DOM globals; @napi-rs/canvas provides compatible
// implementations. Define them once, idempotently.
const g = globalThis as unknown as Record<string, unknown>;
if (!g.DOMMatrix) g.DOMMatrix = DOMMatrix;
if (!g.Path2D) g.Path2D = Path2D;
if (!g.ImageData) g.ImageData = ImageData;

export interface RasterizedPdf {
  pageCount: number;
  firstPagePng: Buffer;
}

interface PdfPageLike {
  getViewport: (o: { scale: number }) => { width: number; height: number };
  render: (o: { canvasContext: unknown; viewport: unknown }) => { promise: Promise<void> };
}
interface PdfDocLike {
  numPages: number;
  getPage: (n: number) => Promise<PdfPageLike>;
  cleanup?: () => Promise<void>;
}

export async function rasterizePdfFirstPage(buffer: Buffer, scale = 2): Promise<RasterizedPdf> {
  const pdfjs = (await import('pdfjs-dist/legacy/build/pdf.mjs')) as unknown as {
    getDocument: (args: { data: Uint8Array; useWorkerFetch?: boolean; isEvalSupported?: boolean }) => { promise: Promise<PdfDocLike> };
  };

  const doc = await pdfjs.getDocument({
    data: new Uint8Array(buffer),
    useWorkerFetch: false,
    isEvalSupported: false,
  }).promise;

  const pageCount = doc.numPages;
  const page = await doc.getPage(1);
  const viewport = page.getViewport({ scale });
  const canvas = createCanvas(Math.ceil(viewport.width), Math.ceil(viewport.height));
  const context = canvas.getContext('2d');

  await page.render({ canvasContext: context, viewport }).promise;
  const firstPagePng = canvas.toBuffer('image/png');

  await doc.cleanup?.();
  return { pageCount, firstPagePng };
}
```

- [ ] **Step 4: Correr y ver que pasa**

Run: `$env:TEMP='D:\Temp'; $env:TMP='D:\Temp'; pnpm --filter @ga10/web test src/server/reports/import/rasterize-pdf.test.ts`
Expected: PASS (2 tests). If `page.render` throws about a missing global or factory, wire it (e.g. expose more @napi-rs/canvas globals, or pass a minimal `canvasFactory` with `create/reset/destroy`), or try the CJS build `'pdfjs-dist/legacy/build/pdf.js'`. Report the working configuration.

- [ ] **Step 5: Typecheck + commit**

```bash
$env:TEMP='D:\Temp'; $env:TMP='D:\Temp'; pnpm --filter @ga10/web exec tsc --noEmit
git add apps/web/src/server/reports/import/rasterize-pdf.ts apps/web/src/server/reports/import/rasterize-pdf.test.ts
git commit -m "feat(reports): PDF first-page rasterization (pdfjs-dist + @napi-rs/canvas)"
```

---

## Task 3: Service `recognizePdfToSpec`

**Files:**
- Modify: `apps/web/src/server/services/report-import.service.ts`
- Modify: `apps/web/src/server/services/report-import.service.test.ts`

- [ ] **Step 1: Escribir el test que falla**

In `apps/web/src/server/services/report-import.service.test.ts`, add a mock for the rasterizer at the top (next to the existing `vi.mock` calls):

```ts
vi.mock('@/server/reports/import/rasterize-pdf', () => ({ rasterizePdfFirstPage: vi.fn() }));
```

Add imports near the top:

```ts
import * as rasterMod from '@/server/reports/import/rasterize-pdf';
import { recognizePdfToSpec } from './report-import.service';
```

Add a test inside the describe (this exercises the REAL `recognizeImageToSpec` → `recognizeTemplate` chain; `recognizeTemplate` is already mocked in this file from F1, and the rasterizer is mocked here):

```ts
  it('recognizePdfToSpec rasterizes then runs the vision path and normalizes ids', async () => {
    vi.mocked(rasterMod.rasterizePdfFirstPage).mockResolvedValue({ pageCount: 1, firstPagePng: Buffer.from([0x89, 0x50, 0x4e, 0x47]) });
    vi.mocked(recognizer.recognizeTemplate).mockResolvedValue({
      pages: [{ size: 'A4', orientation: 'portrait', blocks: [
        { id: 'zzz', type: 'text', bbox: { x: 0, y: 0, w: 0.1, h: 0.1 }, role: 'body', confidence: 1 },
      ] }],
      palette: { primary: '#000', secondary: '#666', background: '#fff' },
      fontFamily: 'sans-serif',
      detectedVariables: [],
    });
    const out = await recognizePdfToSpec(ctx(), Buffer.from('pdf-bytes'));
    expect(rasterMod.rasterizePdfFirstPage).toHaveBeenCalledWith(expect.any(Buffer));
    // vision called with a base64 PNG + image/png mime
    expect(recognizer.recognizeTemplate).toHaveBeenCalledWith(expect.anything(), expect.any(String), 'image/png');
    expect(out.pages[0]!.blocks[0]!.id).toBe('p1b1'); // normalized by recognizeImageToSpec
  });
```

(`recognizer` is already imported as `import * as recognizer from '@/server/reports/ai/template-recognizer'` in this test file from F1. `ctx()` factory already exists.)

- [ ] **Step 2: Correr y ver que falla**

Run: `$env:TEMP='D:\Temp'; $env:TMP='D:\Temp'; pnpm --filter @ga10/web test src/server/services/report-import.service.test.ts`
Expected: FAIL — `recognizePdfToSpec` no existe.

- [ ] **Step 3: Implementar la función**

In `apps/web/src/server/services/report-import.service.ts`, add the import:

```ts
import { rasterizePdfFirstPage } from '@/server/reports/import/rasterize-pdf';
```

And the function (place it next to `recognizeImageToSpec`):

```ts
/** Rasterize a PDF's first page to PNG and run the §19 vision path on it.
 *  Brief §19.1: "PDF → primera página como PNG → runVision". Reuses the image
 *  pipeline (recognizeImageToSpec) verbatim — same provider-policy logging and
 *  block-id normalization. */
export async function recognizePdfToSpec(ctx: RequestContext, buffer: Buffer): Promise<RecognizedSpec> {
  const { firstPagePng } = await rasterizePdfFirstPage(buffer);
  return recognizeImageToSpec(ctx, firstPagePng.toString('base64'), 'image/png');
}
```

- [ ] **Step 4: Correr y ver que pasa**

Run: `$env:TEMP='D:\Temp'; $env:TMP='D:\Temp'; pnpm --filter @ga10/web test src/server/services/report-import.service.test.ts`
Expected: PASS (all existing + the new one).

- [ ] **Step 5: Typecheck + commit**

```bash
$env:TEMP='D:\Temp'; $env:TMP='D:\Temp'; pnpm --filter @ga10/web exec tsc --noEmit
git commit -am "feat(reports): recognizePdfToSpec (rasterize first page -> vision path)"
```

---

## Task 4: Ruta `import-document` acepta PDF

**Files:**
- Modify: `apps/web/src/app/api/reports/ai/import-document/route.ts`
- Modify: `apps/web/src/app/api/reports/ai/import-document/route.test.ts`

- [ ] **Step 1: Añadir tests que fallan**

In `apps/web/src/app/api/reports/ai/import-document/route.test.ts`, change the service mock to include the new function (replace the existing single-fn mock):

```ts
vi.mock('@/server/services/report-import.service', () => ({
  recognizeImageToSpec: vi.fn(),
  recognizePdfToSpec: vi.fn(),
}));
```

Add tests (the existing image + magic-byte + no-file tests stay; ensure the image test still uses `svc.recognizeImageToSpec`):

```ts
  it('routes a real PDF to recognizePdfToSpec', async () => {
    const { PDFDocument } = await import('pdf-lib');
    const d = await PDFDocument.create();
    d.addPage([595, 842]);
    const pdf = Buffer.from(await d.save());
    vi.mocked(svc.recognizePdfToSpec).mockResolvedValue(spec);
    const res = await handleImportDocument({ req: makeReq({ bytes: pdf, type: 'application/pdf' }), ctx, claims });
    expect(res.status).toBe(200);
    expect(svc.recognizePdfToSpec).toHaveBeenCalledWith(expect.anything(), expect.any(Buffer));
  });

  it('rejects DOCX as not-yet-supported (F2b)', async () => {
    const { Document, Packer, Paragraph, TextRun } = await import('docx');
    const d = new Document({ sections: [{ children: [new Paragraph({ children: [new TextRun('x')] })] }] });
    const docx = await Packer.toBuffer(d);
    const fd = new FormData();
    fd.set('file', new File([new Uint8Array(docx)], 'r.docx', { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' }));
    const req = new Request('http://localhost/x', { method: 'POST', body: fd });
    const res = await handleImportDocument({ req, ctx, claims });
    expect(res.status).toBe(400);
  });
```

- [ ] **Step 2: Correr y ver que falla**

Run: `$env:TEMP='D:\Temp'; $env:TMP='D:\Temp'; pnpm --filter @ga10/web test src/app/api/reports/ai/import-document/route.test.ts`
Expected: FAIL — PDF currently rejected (not in allow-list) / `recognizePdfToSpec` not called.

- [ ] **Step 3: Extender la ruta**

Edit `apps/web/src/app/api/reports/ai/import-document/route.ts`. Update the import to include `recognizePdfToSpec`, add the PDF mime, and branch by detected format. The validation + dispatch becomes:

```ts
import { recognizeImageToSpec, recognizePdfToSpec } from '@/server/services/report-import.service';

const IMAGE_MIME = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/gif']);
const PDF_MIME = 'application/pdf';
const MAX_SIZE_BYTES = 10 * 1024 * 1024; // 10 MB
```

Inside `handleImportDocument`, replace the image-only validation + dispatch with:

```ts
  const buffer = Buffer.from(await blob.arrayBuffer());

  // Magic-byte validation (rules/security.md): trust the bytes, not the label.
  const ft = await fromBuffer(buffer);
  if (!ft || (!IMAGE_MIME.has(ft.mime) && ft.mime !== PDF_MIME)) {
    return error(400, 'invalid_file', { allowed: [...IMAGE_MIME, PDF_MIME] });
  }

  try {
    const spec =
      ft.mime === PDF_MIME
        ? await recognizePdfToSpec(ctx as RequestContext, buffer)
        : await recognizeImageToSpec(ctx as RequestContext, buffer.toString('base64'), ft.mime);
    return json({ spec });
  } catch (err) {
    if (err instanceof HttpError) {
      return error(err.status, err.code, process.env.NODE_ENV !== 'production' ? err.details : undefined);
    }
    const msg = err instanceof Error ? err.message : 'recognition_failed';
    return error(502, 'recognition_failed', process.env.NODE_ENV !== 'production' ? msg : undefined);
  }
```

(DOCX and any other type fall through the allow-list check → `400 invalid_file`. Keep the existing size check + `file_required` guard above this block unchanged.)

- [ ] **Step 4: Correr y ver que pasa**

Run: `$env:TEMP='D:\Temp'; $env:TMP='D:\Temp'; pnpm --filter @ga10/web test src/app/api/reports/ai/import-document/route.test.ts`
Expected: PASS (existing image/magic-byte/no-file + new pdf + docx-rejected).

- [ ] **Step 5: Typecheck + commit**

```bash
$env:TEMP='D:\Temp'; $env:TMP='D:\Temp'; pnpm --filter @ga10/web exec tsc --noEmit
git commit -am "feat(reports): import-document route accepts PDF (rasterize -> vision)"
```

---

## Task 5: Cliente — `accept` PDF en el attach

**Files:**
- Modify: `apps/web/src/components/reports/designer/copilot/CopilotCommandBox.tsx`

- [ ] **Step 1: Ampliar el `accept`**

In `apps/web/src/components/reports/designer/copilot/CopilotCommandBox.tsx`, find the hidden file input (currently `accept="image/png,image/jpeg,image/webp,image/gif"`) and add PDF:

```tsx
<input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp,image/gif,application/pdf" style={{ display: 'none' }} onChange={onPickFile} />
```

(No other change. The hook/flow are format-agnostic; the existing `CopilotCommandBox.test.tsx` still passes with a PNG.)

- [ ] **Step 2: Verificar test existente + typecheck**

Run: `$env:TEMP='D:\Temp'; $env:TMP='D:\Temp'; pnpm --filter @ga10/web test src/components/reports/designer/copilot/CopilotCommandBox.test.tsx`
Expected: PASS (2 tests, sin cambios).
Run: `$env:TEMP='D:\Temp'; $env:TMP='D:\Temp'; pnpm --filter @ga10/web exec tsc --noEmit` — 0 errores.

- [ ] **Step 3: Commit**

```bash
git commit -am "feat(reports): accept PDF in the designer AI Assistant file picker"
```

---

## Task 6: Gate de verificación + docs

**Files:**
- Modify: `docs/superpowers/specs/2026-06-03-reports-document-import-to-template-design.md`

- [ ] **Step 1: Workspace typecheck**

Run: `$env:TEMP='D:\Temp'; $env:TMP='D:\Temp'; pnpm -w typecheck`
Expected: `apps/web` 0 errores. (El fallo pre-existente de `apps/worker` en `embedding.ts`/`bug-report-ai.job.ts` es ajeno — regístralo verbatim, NO lo arregles. Cualquier error en archivos de F2a SÍ se arregla.)

- [ ] **Step 2: Lint del módulo**

Run: `$env:TEMP='D:\Temp'; $env:TMP='D:\Temp'; pnpm --filter @ga10/web lint`
Expected: 0 ERRORES en los archivos nuevos de F2a (warnings de estilo aceptados). Arregla errores en nuestros archivos; los pre-existentes ajenos quedan fuera.

- [ ] **Step 3: Correr la suite de import (F1 + F2a)**

Run:
```
$env:TEMP='D:\Temp'; $env:TMP='D:\Temp'; pnpm --filter @ga10/web test src/server/reports/import src/server/services/report-import.service.test.ts src/app/api/reports/ai/import-document src/components/reports/designer/copilot
```
Expected: todo verde (incluye rasterize-pdf, service, route, copilot).

- [ ] **Step 4: Marcar F2a en el spec**

In `docs/superpowers/specs/2026-06-03-reports-document-import-to-template-design.md`, en "Plan incremental", dentro del bullet `- **F2 — PDF/Word (RASTERIZAR → VISIÓN...)`, prefija el sub-bullet `- **F2a — PDF (síncrono web):**` con `✅ ` y añade ` (implementado — ver docs/superpowers/plans/2026-06-03-reports-document-import-f2a-pdf.md)`.

- [ ] **Step 5: Commit final**

```bash
git add docs/superpowers/specs/2026-06-03-reports-document-import-to-template-design.md
git commit -m "docs(reports): mark F2a (PDF rasterize->vision, synchronous web) complete"
```

---

## Notas de riesgo

- **pdfjs render en Node (Task 2):** es la parte frágil. La legacy build + globals de @napi-rs/canvas suele bastar; si no, pasar un `canvasFactory` o probar el build `.js` (CJS). El test exige un PNG válido (magic bytes), así que un wiring roto se detecta enseguida.
- **@napi-rs/canvas en Docker:** tiene binarios precompilados (glibc y musl). Verificar que la base del Dockerfile de `apps/web` los soporte (Debian/glibc estándar de la imagen node sí). Si la imagen es alpine/musl, @napi-rs/canvas tiene build musl — debería resolver solo.
- **Primera página solamente (brief-literal):** F2a rasteriza/visiona solo la 1ª página. Reportes multipágina → solo se captura la portada/primera página como plantilla. Multipágina (rasterizar+visión por página + merge de specs) queda como mejora posterior; se documenta para no sorprender.
- **Latencia:** rasterizado (~100-500ms) + visión (~10-20s) corren síncronos en la request, igual que la imagen en F1. Aceptable en el server Node de larga duración.
- **DOCX:** fuera de alcance de F2a → la ruta lo rechaza con 400. Se habilita en F2b (worker + LibreOffice).
