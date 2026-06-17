> ⚠️ **SUPERSEDED (2026-06-03).** Este plan describía el enfoque de **extracción de
> texto + LLM-texto**, que **diverge del brief §19** (manda *rasterizar PDF/DOCX → PNG →
> `runVision`*). Reemplazado por: `2026-06-03-reports-document-import-f2a-pdf.md` (PDF,
> rasterizar→visión, síncrono web) y un futuro F2b (DOCX vía worker + LibreOffice).
> No ejecutar este plan.

---

# Importar documento → plantilla editable (F2: PDF/Word, síncrono en web) — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Aceptar PDF y Word (.docx) en la misma ruta `import-document` que ya maneja imágenes: extraer el contenido en la web (pdfjs-dist texto+posiciones para PDF, `mammoth.convertToHtml` para DOCX), estructurarlo con un LLM de texto (`llm().complete()`, §19-compliant) en un `RecognizedSpec`, y reusar sin cambios el panel de revisión, el `generate` y el mapper de F1.

**Architecture:** Síncrono en web (apps/web es un proceso Node de larga duración, sin timeout serverless — igual que el camino de imagen de F1). Sin worker, sin migración Prisma, sin WebSocket. Por formato: PDF → pdfjs-dist (texto con posiciones normalizadas) → LLM estructura; DOCX → mammoth (HTML semántico) → LLM estructura. Ambos convergen en `RecognizedSpec` (de F1) y pasan por el mismo `generateCanvasFromSpec`/`createTemplateFromSpec`. Tope de páginas configurable por ENV.

**Tech Stack:** Next.js 15 route handler (runtime nodejs), `pdfjs-dist` (legacy build) + `mammoth` (nuevas deps en apps/web), `llm().complete()` text client vía provider-policy, Zod (`recognizedSpecSchema` de `@ga10/shared`), `file-type` v16 (`fromBuffer`), Vitest. Fixtures de test generados con `pdf-lib` y `docx` (ambos ya en apps/web).

**Alcance:** SOLO PDF + .docx, síncrono. Reusa todo lo de F1 (panel, hook, generate route, mapper, schema). NO toca apps/worker, NO añade tabla Prisma, NO añade WebSocket. Multi-página acotado por un tope ENV (no hay selector de rango en UI — diferido a una fase posterior). El refinamiento IA (F4) y el overlay sobre el original (F3) siguen fuera de alcance.

---

## Contratos verificados (anclas)

- `llm()` desde `@/server/ai/client`: `llm().complete({ system, user, json?, maxTokens? }) → Promise<{ text: string; model: string; usage?: { inputTokens: number; outputTokens: number } }>`. El JSON viene en `.text`; hay que quitar fences ```` ```json ````. NO loguea a `ai_prompt_log` (lo hace el caller).
- Logging §19: replicar el helper `logPrompt` de `apps/web/src/server/reports/ai/template-recognizer.ts` (fire-and-forget a `ctx.prisma.ai_prompt_log.create`, `surface:'web'`, `feature:'reports:structure-document'`).
- `file-type` v16.5.4 `fromBuffer`: PDF → `application/pdf` (fiable); DOCX → `application/vnd.openxmlformats-officedocument.wordprocessingml.document` (casi siempre), con fallback: `application/zip` + nombre `.docx` + magic `PK\x03\x04` → docx (espejo de `apps/worker/src/jobs/parse-doc.job.ts`).
- `mammoth` (nueva dep web): `mammoth.convertToHtml({ buffer }) → Promise<{ value: string; messages: [] }>`; `import mammoth from 'mammoth'` funciona en runtime nodejs.
- `pdfjs-dist` (nueva dep web): `const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs'); const doc = await pdfjs.getDocument({ data: new Uint8Array(buffer), useWorkerFetch: false, isEvalSupported: false }).promise;` → `page.getTextContent()` items con `.str`, `.transform` (`[4]`=x, `[5]`=y, origen abajo-izquierda; convertir a arriba-izquierda con `viewport.height - y`); `page.getViewport({scale:1}).width/.height` para normalizar. Requiere `'pdfjs-dist'` en `serverExternalPackages` de `next.config.ts`.
- Ruta y service actuales (post-F1): `apps/web/src/app/api/reports/ai/import-document/route.ts` (`handleImportDocument`, `ALLOWED_MIME` solo imagen, llama `recognizeImageToSpec`) y `apps/web/src/server/services/report-import.service.ts` (`recognizeImageToSpec` normaliza ids `p{pi}b{bi}`, `generateCanvasFromSpec`, `createTemplateFromSpec`).
- `RecognizedSpec` / `recognizedSpecSchema` de `@ga10/shared` (de F1) — el output del structurer DEBE conformar a esto.

---

## File Structure

**Crear:**
- `apps/web/src/server/reports/import/extract-pdf.ts` — pdfjs-dist → líneas con bbox normalizado por página (+test).
- `apps/web/src/server/reports/import/extract-docx.ts` — mammoth → HTML semántico (+test).
- `apps/web/src/server/ai/prompts/report-document-structurer.ts` — prompts del structurer (texto).
- `apps/web/src/server/reports/import/structure-document.ts` — extracción → `llm().complete` → `RecognizedSpec` validado + log §19 (+test).

**Modificar:**
- `apps/web/package.json` — deps `pdfjs-dist`, `mammoth`.
- `apps/web/next.config.ts` — `serverExternalPackages` += `'pdfjs-dist'`.
- `apps/web/src/server/services/report-import.service.ts` — extraer helper `normalizeBlockIds`; añadir `structureDocumentToSpec(ctx, buffer, format, maxPages)` (+test ampliado).
- `apps/web/src/app/api/reports/ai/import-document/route.ts` — aceptar pdf/docx, detección de formato, tope de páginas, dispatch (+test ampliado).
- `apps/web/src/components/reports/designer/copilot/CopilotCommandBox.tsx` — `accept` del file input += pdf/docx.

---

## Task 1: Deps + next.config

**Files:**
- Modify: `apps/web/package.json`
- Modify: `apps/web/next.config.ts`

- [ ] **Step 1: Añadir dependencias**

Run: `pnpm --filter @ga10/web add pdfjs-dist mammoth`
Expected: `pdfjs-dist` y `mammoth` aparecen en `apps/web/package.json` dependencies.

- [ ] **Step 2: Externalizar pdfjs-dist en next.config**

In `apps/web/next.config.ts`, find the `serverExternalPackages` array (currently `['jsdom', 'isomorphic-dompurify', 'bullmq', '@anthropic-ai/sdk']`) and add `'pdfjs-dist'`:

```ts
  serverExternalPackages: ['jsdom', 'isomorphic-dompurify', 'bullmq', '@anthropic-ai/sdk', 'pdfjs-dist'],
```

(If the exact array differs, append `'pdfjs-dist'` to whatever it currently contains — do not remove existing entries.)

- [ ] **Step 3: Verificar typecheck/build no rompe**

Run: `$env:TEMP='D:\Temp'; $env:TMP='D:\Temp'; pnpm --filter @ga10/web exec tsc --noEmit`
Expected: 0 errores. (Las deps nuevas son server-only; aún no se importan.)

- [ ] **Step 4: Commit**

```bash
git add apps/web/package.json apps/web/next.config.ts pnpm-lock.yaml
git commit -m "build(reports): add pdfjs-dist + mammoth to web for document import"
```
(`pnpm-lock.yaml` puede estar gitignored en este repo; si `git add` lo ignora, commitea solo los dos archivos.)

---

## Task 2: Helper `normalizeBlockIds` (DRY) en el service

**Files:**
- Modify: `apps/web/src/server/services/report-import.service.ts`
- Modify: `apps/web/src/server/services/report-import.service.test.ts`

- [ ] **Step 1: Añadir el test que falla**

Append to `apps/web/src/server/services/report-import.service.test.ts` (inside the existing `describe`):

```ts
  it('normalizeBlockIds rewrites block ids to deterministic unique p{page}b{block}', () => {
    const dup: RecognizedSpec = {
      pages: [
        { size: 'A4', orientation: 'portrait', blocks: [
          { id: 'x', type: 'text', bbox: { x: 0, y: 0, w: 0.1, h: 0.1 }, role: 'body', confidence: 1 },
          { id: 'x', type: 'text', bbox: { x: 0, y: 0.2, w: 0.1, h: 0.1 }, role: 'body', confidence: 1 },
        ] },
        { size: 'A4', orientation: 'portrait', blocks: [
          { id: 'x', type: 'text', bbox: { x: 0, y: 0, w: 0.1, h: 0.1 }, role: 'body', confidence: 1 },
        ] },
      ],
      palette: { primary: '#000', secondary: '#666', background: '#fff' },
      fontFamily: 'serif',
      detectedVariables: [],
    };
    const out = normalizeBlockIds(dup);
    expect(out.pages.flatMap((p) => p.blocks.map((b) => b.id))).toEqual(['p1b1', 'p1b2', 'p2b1']);
  });
```

Add `normalizeBlockIds` to the import list at the top of the test from `./report-import.service`.

- [ ] **Step 2: Correr y ver que falla**

Run: `$env:TEMP='D:\Temp'; $env:TMP='D:\Temp'; pnpm --filter @ga10/web test src/server/services/report-import.service.test.ts`
Expected: FAIL — `normalizeBlockIds` no existe / no exportado.

- [ ] **Step 3: Extraer el helper y reusarlo**

In `apps/web/src/server/services/report-import.service.ts`, add an exported helper and use it inside `recognizeImageToSpec` (replacing the inline `.map` normalization):

```ts
/** Rewrite block ids to deterministic, globally-unique `p{page}b{block}` values.
 *  The model can emit duplicate ids; the review panel uses block.id as the
 *  edit/identity key, so duplicates would cause multi-delete/multi-reclassify. */
export function normalizeBlockIds(spec: RecognizedSpec): RecognizedSpec {
  return {
    ...spec,
    pages: spec.pages.map((p, pi) => ({
      ...p,
      blocks: p.blocks.map((b, bi) => ({ ...b, id: `p${pi + 1}b${bi + 1}` })),
    })),
  };
}
```

Then change `recognizeImageToSpec` to use it:

```ts
export async function recognizeImageToSpec(
  ctx: RequestContext,
  imageBase64: string,
  mimeType: string,
): Promise<RecognizedSpec> {
  const spec = await recognizeTemplate(ctx, imageBase64, mimeType);
  return normalizeBlockIds(spec);
}
```

- [ ] **Step 4: Correr y ver que pasa**

Run: `$env:TEMP='D:\Temp'; $env:TMP='D:\Temp'; pnpm --filter @ga10/web test src/server/services/report-import.service.test.ts`
Expected: PASS (all existing + the new one). The existing "delegates and normalizes block ids to be unique" test still passes (same behavior, now via the helper).

- [ ] **Step 5: Typecheck + commit**

```bash
$env:TEMP='D:\Temp'; $env:TMP='D:\Temp'; pnpm --filter @ga10/web exec tsc --noEmit
git commit -am "refactor(reports): extract normalizeBlockIds helper for reuse by F2"
```

---

## Task 3: Extracción PDF (`extract-pdf.ts`)

**Files:**
- Create: `apps/web/src/server/reports/import/extract-pdf.ts`
- Create: `apps/web/src/server/reports/import/extract-pdf.test.ts`

- [ ] **Step 1: Escribir el test que falla**

Create `apps/web/src/server/reports/import/extract-pdf.test.ts` (generates a real PDF with `pdf-lib`, then extracts):

```ts
import { describe, expect, it } from 'vitest';
import { PDFDocument, StandardFonts } from 'pdf-lib';
import { extractPdf } from './extract-pdf';

async function makePdf(): Promise<Buffer> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const page = doc.addPage([595, 842]); // A4 portrait pt
  page.drawText('Informe de Beneficiario', { x: 60, y: 780, size: 18, font });
  page.drawText('Nombre: Juan Perez', { x: 60, y: 700, size: 12, font });
  const bytes = await doc.save();
  return Buffer.from(bytes);
}

describe('extractPdf', () => {
  it('extracts text lines with normalized top-left bboxes', async () => {
    const ext = await extractPdf(await makePdf(), 5);
    expect(ext.pageCount).toBe(1);
    expect(ext.pages).toHaveLength(1);
    const text = ext.pages[0]!.lines.map((l) => l.text).join(' ');
    expect(text).toContain('Informe de Beneficiario');
    expect(text).toContain('Juan Perez');
    // The title is near the top of the page → small normalized y.
    const title = ext.pages[0]!.lines.find((l) => l.text.includes('Informe'))!;
    expect(title.bbox.y).toBeGreaterThanOrEqual(0);
    expect(title.bbox.y).toBeLessThan(0.2);
    expect(title.bbox.x).toBeGreaterThan(0);
    expect(title.bbox.x).toBeLessThan(1);
  });

  it('respects the maxPages cap', async () => {
    const doc = await PDFDocument.create();
    doc.addPage([595, 842]);
    doc.addPage([595, 842]);
    doc.addPage([595, 842]);
    const buf = Buffer.from(await doc.save());
    const ext = await extractPdf(buf, 2);
    expect(ext.pageCount).toBe(3);
    expect(ext.pages).toHaveLength(2); // only 2 processed
  });
});
```

- [ ] **Step 2: Correr y ver que falla**

Run: `$env:TEMP='D:\Temp'; $env:TMP='D:\Temp'; pnpm --filter @ga10/web test src/server/reports/import/extract-pdf.test.ts`
Expected: FAIL — module not found.

- [ ] **Step 3: Implementar la extracción**

Create `apps/web/src/server/reports/import/extract-pdf.ts`:

```ts
// PDF text extraction WITH positions, using the legacy (Node-safe) pdfjs-dist
// build. We collapse pdfjs text items into one "line" per item, normalized to
// 0..1 top-left coordinates, so the LLM structurer can group them into blocks
// while preserving the document's spatial layout. No rasterization.

export interface PdfLine {
  text: string;
  /** Normalized 0..1, top-left origin. */
  bbox: { x: number; y: number; w: number; h: number };
}

export interface PdfPage {
  lines: PdfLine[];
}

export interface PdfExtraction {
  /** Total pages in the document. */
  pageCount: number;
  /** Processed pages (≤ maxPages). */
  pages: PdfPage[];
}

interface TextItemLike {
  str: string;
  transform: number[]; // [a,b,c,d,e,f] — e=x, f=y (PDF user space, bottom-left origin)
  width: number;
  height: number;
}

export async function extractPdf(buffer: Buffer, maxPages: number): Promise<PdfExtraction> {
  // Legacy build avoids DOMMatrix/canvas/worker assumptions in pure Node.
  const pdfjs = (await import('pdfjs-dist/legacy/build/pdf.mjs')) as unknown as {
    getDocument: (args: { data: Uint8Array; useWorkerFetch?: boolean; isEvalSupported?: boolean }) => { promise: Promise<PdfDocLike> };
  };

  const doc = await pdfjs.getDocument({
    data: new Uint8Array(buffer),
    useWorkerFetch: false,
    isEvalSupported: false,
  }).promise;

  const pageCount = doc.numPages;
  const limit = Math.min(pageCount, Math.max(1, maxPages));
  const pages: PdfPage[] = [];

  for (let p = 1; p <= limit; p++) {
    const page = await doc.getPage(p);
    const viewport = page.getViewport({ scale: 1 });
    const pw = viewport.width || 1;
    const ph = viewport.height || 1;
    const content = await page.getTextContent();

    const lines: PdfLine[] = [];
    for (const raw of content.items) {
      const item = raw as unknown as TextItemLike;
      const str = item.str?.trim();
      if (!str) continue;
      const x = item.transform[4] ?? 0;
      const yBottom = item.transform[5] ?? 0;
      const w = item.width ?? 0;
      const h = item.height ?? 0;
      // pdfjs y origin is bottom-left; convert to top-left and normalize.
      const yTop = ph - yBottom - h;
      lines.push({
        text: str,
        bbox: {
          x: clamp01(x / pw),
          y: clamp01(yTop / ph),
          w: clamp01(w / pw),
          h: clamp01(h / ph),
        },
      });
    }
    pages.push({ lines });
  }

  await doc.cleanup?.();
  return { pageCount, pages };
}

function clamp01(n: number): number {
  if (Number.isNaN(n)) return 0;
  return Math.max(0, Math.min(1, n));
}

interface PdfPageLike {
  getViewport: (o: { scale: number }) => { width: number; height: number };
  getTextContent: () => Promise<{ items: unknown[] }>;
}
interface PdfDocLike {
  numPages: number;
  getPage: (n: number) => Promise<PdfPageLike>;
  cleanup?: () => Promise<void>;
}
```

- [ ] **Step 4: Correr y ver que pasa**

Run: `$env:TEMP='D:\Temp'; $env:TMP='D:\Temp'; pnpm --filter @ga10/web test src/server/reports/import/extract-pdf.test.ts`
Expected: PASS (2 tests). If pdfjs legacy import path errors in the vitest/node env, try `'pdfjs-dist/legacy/build/pdf.js'` (CJS) instead of `.mjs`; report which worked.

- [ ] **Step 5: Typecheck + commit**

```bash
$env:TEMP='D:\Temp'; $env:TMP='D:\Temp'; pnpm --filter @ga10/web exec tsc --noEmit
git add apps/web/src/server/reports/import/extract-pdf.ts apps/web/src/server/reports/import/extract-pdf.test.ts
git commit -m "feat(reports): PDF text+position extraction via pdfjs-dist (legacy build)"
```

---

## Task 4: Extracción DOCX (`extract-docx.ts`)

**Files:**
- Create: `apps/web/src/server/reports/import/extract-docx.ts`
- Create: `apps/web/src/server/reports/import/extract-docx.test.ts`

- [ ] **Step 1: Escribir el test que falla**

Create `apps/web/src/server/reports/import/extract-docx.test.ts` (builds a real .docx with the `docx` package, then extracts):

```ts
import { describe, expect, it } from 'vitest';
import { Document, Packer, Paragraph, HeadingLevel, TextRun } from 'docx';
import { extractDocx } from './extract-docx';

async function makeDocx(): Promise<Buffer> {
  const doc = new Document({
    sections: [{
      children: [
        new Paragraph({ heading: HeadingLevel.HEADING_1, children: [new TextRun('Constancia')] }),
        new Paragraph({ children: [new TextRun('Beneficiario: Maria Lopez')] }),
      ],
    }],
  });
  return Packer.toBuffer(doc);
}

describe('extractDocx', () => {
  it('returns semantic HTML containing the document content', async () => {
    const ext = await extractDocx(await makeDocx());
    expect(ext.html).toContain('Constancia');
    expect(ext.html).toContain('Maria Lopez');
    // mammoth maps Heading 1 → <h1>
    expect(ext.html.toLowerCase()).toContain('<h1>');
  });
});
```

- [ ] **Step 2: Correr y ver que falla**

Run: `$env:TEMP='D:\Temp'; $env:TMP='D:\Temp'; pnpm --filter @ga10/web test src/server/reports/import/extract-docx.test.ts`
Expected: FAIL — module not found.

- [ ] **Step 3: Implementar la extracción**

Create `apps/web/src/server/reports/import/extract-docx.ts`:

```ts
// DOCX extraction via mammoth → semantic HTML (headings, paragraphs, tables,
// lists). DOCX has no fixed page geometry (it's reflowable), so we give the LLM
// structurer the semantic HTML and let it synthesize a top-to-bottom layout.
import mammoth from 'mammoth';

export interface DocxExtraction {
  html: string;
}

export async function extractDocx(buffer: Buffer): Promise<DocxExtraction> {
  const result = await mammoth.convertToHtml({ buffer });
  return { html: result.value };
}
```

- [ ] **Step 4: Correr y ver que pasa**

Run: `$env:TEMP='D:\Temp'; $env:TMP='D:\Temp'; pnpm --filter @ga10/web test src/server/reports/import/extract-docx.test.ts`
Expected: PASS. If `import mammoth from 'mammoth'` fails under vitest (ESM/CJS interop), use `import * as mammoth from 'mammoth'` and call `mammoth.convertToHtml`; report which worked.

- [ ] **Step 5: Typecheck + commit**

```bash
$env:TEMP='D:\Temp'; $env:TMP='D:\Temp'; pnpm --filter @ga10/web exec tsc --noEmit
git add apps/web/src/server/reports/import/extract-docx.ts apps/web/src/server/reports/import/extract-docx.test.ts
git commit -m "feat(reports): DOCX semantic-HTML extraction via mammoth"
```

---

## Task 5: Prompt del structurer

**Files:**
- Create: `apps/web/src/server/ai/prompts/report-document-structurer.ts`

- [ ] **Step 1: Crear el prompt**

Create `apps/web/src/server/ai/prompts/report-document-structurer.ts`:

```ts
// Text-LLM structuring prompts: turn extracted document content (PDF positioned
// text lines, or DOCX semantic HTML) into the SAME RecognizedSpec JSON the
// vision recognizer emits. The deterministic mapper (recognition-to-canvas)
// then builds the editable CanvasState.

export const DOCUMENT_STRUCTURER_SYSTEM = `You are a document-layout analysis expert. You receive the extracted contents of ONE report document (already parsed from a PDF or Word file) and must output a normalized, editable report-template spec.

Respond ONLY with a valid JSON object. No prose, no markdown fences.

The JSON MUST match exactly this shape:
{
  "pages": [
    {
      "size": "A4",
      "orientation": "portrait",
      "blocks": [
        {
          "id": "b1",
          "type": "text",
          "bbox": { "x": 0.1, "y": 0.05, "w": 0.8, "h": 0.06 },
          "role": "header",
          "text": "Detected text or {{variable}}",
          "binding": "persona.nombre",
          "confidence": 0.9,
          "style": { "color": "#000000", "fontSize": 14, "align": "left", "fontWeight": "normal" }
        }
      ]
    }
  ],
  "palette": { "primary": "#000000", "secondary": "#666666", "background": "#ffffff" },
  "fontFamily": "sans-serif",
  "detectedVariables": ["variable"]
}

Rules:
- bbox values x/y/w/h are FRACTIONS in [0,1] relative to the page (x,y = top-left corner; w,h = size). Never use pixels or points.
- "type" MUST be one of: text, table, image, qr, signature, chart, barcode, shape. Do NOT invent other types.
- "role" MUST be one of: header, body, footer.
- For PDF input you are given text lines WITH their normalized bbox — GROUP adjacent lines into meaningful blocks (a heading, a paragraph, a table) and PRESERVE their positions. Use the bbox of the grouped region.
- For DOCX/HTML input you are given semantic HTML with NO positions — synthesize a clean top-to-bottom A4 layout: place blocks in reading order with reasonable non-overlapping bboxes (headers near the top, footer at the bottom). Map <h1>/<h2> to heading text blocks, <table> to a "table" block, paragraphs to "text" blocks.
- "binding" is optional: include it only when a value clearly maps to a data field (e.g. a labelled value like "Nombre: Juan" → binding "persona.nombre"). Use dot paths.
- Put any dynamic field as {{variableName}} inside "text", and also list the bare names in "detectedVariables".
- "confidence" is a fraction in [0,1].
- "style" and "text" are optional. Omit "style" if nothing distinctive was detected.
- Output at most the pages you are given.`;

export function buildStructurerUser(input: { format: 'pdf'; pages: { lines: { text: string; bbox: { x: number; y: number; w: number; h: number } }[] }[] } | { format: 'docx'; html: string }): string {
  if (input.format === 'docx') {
    return `INPUT FORMAT: DOCX (semantic HTML, no positions). Produce a single A4 portrait page with a clean top-to-bottom layout.\n\nHTML:\n${input.html.slice(0, 20000)}`;
  }
  const pagesText = input.pages
    .map((pg, i) => {
      const lines = pg.lines
        .map((l) => `[x=${l.bbox.x.toFixed(3)} y=${l.bbox.y.toFixed(3)} w=${l.bbox.w.toFixed(3)} h=${l.bbox.h.toFixed(3)}] ${l.text}`)
        .join('\n');
      return `--- PAGE ${i + 1} (A4) ---\n${lines}`;
    })
    .join('\n\n');
  return `INPUT FORMAT: PDF text lines with normalized bboxes (group adjacent lines into blocks, preserve positions). Produce one spec page per input page.\n\n${pagesText.slice(0, 24000)}`;
}
```

- [ ] **Step 2: Typecheck + commit**

```bash
$env:TEMP='D:\Temp'; $env:TMP='D:\Temp'; pnpm --filter @ga10/web exec tsc --noEmit
git add apps/web/src/server/ai/prompts/report-document-structurer.ts
git commit -m "feat(reports): text-LLM document structurer prompts"
```

---

## Task 6: Structurer (`structure-document.ts`)

**Files:**
- Create: `apps/web/src/server/reports/import/structure-document.ts`
- Create: `apps/web/src/server/reports/import/structure-document.test.ts`

- [ ] **Step 1: Escribir el test que falla**

Create `apps/web/src/server/reports/import/structure-document.test.ts`:

```ts
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/server/ai/client', () => ({ llm: vi.fn() }));

import { llm } from '@/server/ai/client';
import { structureDocument } from './structure-document';

const SPEC_JSON = JSON.stringify({
  pages: [{ size: 'A4', orientation: 'portrait', blocks: [
    { id: 'b1', type: 'text', bbox: { x: 0.1, y: 0.05, w: 0.8, h: 0.06 }, role: 'header', text: 'Hola {{nombre}}', confidence: 0.9 },
  ] }],
  palette: { primary: '#000', secondary: '#666', background: '#fff' },
  fontFamily: 'sans-serif',
  detectedVariables: ['nombre'],
});

function ctx() {
  return {
    prisma: { ai_prompt_log: { create: vi.fn().mockResolvedValue({}) } },
    user: { id: 'u1', officeIds: ['o1'] },
    logger: { warn: vi.fn() },
  } as unknown as Parameters<typeof structureDocument>[0];
}

describe('structureDocument', () => {
  beforeEach(() => vi.mocked(llm).mockReset());

  it('structures a docx HTML input into a validated RecognizedSpec and logs spend', async () => {
    const complete = vi.fn().mockResolvedValue({ text: '```json\n' + SPEC_JSON + '\n```', model: 'gpt-4o', usage: { inputTokens: 5, outputTokens: 9 } });
    vi.mocked(llm).mockReturnValue({ complete } as never);
    const c = ctx();
    const spec = await structureDocument(c, { format: 'docx', html: '<h1>Hola</h1>' });
    expect(spec.pages[0]!.blocks[0]!.text).toBe('Hola {{nombre}}');
    expect(spec.detectedVariables).toEqual(['nombre']);
    expect(complete).toHaveBeenCalledWith(expect.objectContaining({ json: true }));
    expect(c.prisma.ai_prompt_log.create).toHaveBeenCalled(); // §19 logging
  });

  it('throws BadRequestError when the model returns a malformed spec', async () => {
    const complete = vi.fn().mockResolvedValue({ text: '{"pages": []}', model: 'gpt-4o' });
    vi.mocked(llm).mockReturnValue({ complete } as never);
    await expect(structureDocument(ctx(), { format: 'docx', html: '<p>x</p>' })).rejects.toThrow();
  });
});
```

- [ ] **Step 2: Correr y ver que falla**

Run: `$env:TEMP='D:\Temp'; $env:TMP='D:\Temp'; pnpm --filter @ga10/web test src/server/reports/import/structure-document.test.ts`
Expected: FAIL — module not found.

- [ ] **Step 3: Implementar el structurer**

Create `apps/web/src/server/reports/import/structure-document.ts`:

```ts
import { recognizedSpecSchema, type RecognizedSpec } from '@ga10/shared';
import { llm } from '@/server/ai/client';
import type { RequestContext } from '@/server/http/context';
import { BadRequestError } from '@/server/http/errors';
import { DOCUMENT_STRUCTURER_SYSTEM, buildStructurerUser } from '@/server/ai/prompts/report-document-structurer';
import type { PdfPage } from './extract-pdf';

export type StructureInput =
  | { format: 'pdf'; pages: PdfPage[] }
  | { format: 'docx'; html: string };

const FEATURE = 'reports:structure-document';

function logPrompt(
  ctx: RequestContext,
  entry: { model: string; inputTokens: number; outputTokens: number; durationMs: number; status: 'ok' | 'error' },
): void {
  // Fire-and-forget: a logging failure must never fail the request (§19).
  ctx.prisma.ai_prompt_log
    .create({
      data: {
        userId: ctx.user?.id,
        officeId: ctx.user?.officeIds?.[0],
        feature: FEATURE,
        surface: 'web',
        model: entry.model,
        inputTokens: entry.inputTokens,
        outputTokens: entry.outputTokens,
        durationMs: entry.durationMs,
        status: entry.status,
      },
    })
    .catch((err: unknown) => ctx.logger.warn({ err }, 'reports: structure-document prompt log write failed'));
}

/** Structure extracted PDF/DOCX content into a validated RecognizedSpec via the
 *  text LLM (provider-policy `llm()`, §19-compliant logging + Zod validation). */
export async function structureDocument(ctx: RequestContext, input: StructureInput): Promise<RecognizedSpec> {
  const startedAt = Date.now();
  const res = await llm().complete({
    system: DOCUMENT_STRUCTURER_SYSTEM,
    user: buildStructurerUser(input),
    json: true,
    maxTokens: 4096,
  });

  logPrompt(ctx, {
    model: res.model,
    inputTokens: res.usage?.inputTokens ?? 0,
    outputTokens: res.usage?.outputTokens ?? 0,
    durationMs: Date.now() - startedAt,
    status: 'ok',
  });

  const cleaned = res.text.replace(/^```(?:json)?\s*/i, '').replace(/\s*```\s*$/i, '').trim();

  let parsed: unknown;
  try {
    parsed = JSON.parse(cleaned);
  } catch {
    throw new BadRequestError('structure_invalid_json');
  }

  const result = recognizedSpecSchema.safeParse(parsed);
  if (!result.success) {
    throw new BadRequestError('structure_invalid_shape', result.error.flatten());
  }
  return result.data;
}
```

- [ ] **Step 4: Correr y ver que pasa**

Run: `$env:TEMP='D:\Temp'; $env:TMP='D:\Temp'; pnpm --filter @ga10/web test src/server/reports/import/structure-document.test.ts`
Expected: PASS (2 tests).

- [ ] **Step 5: Typecheck + commit**

```bash
$env:TEMP='D:\Temp'; $env:TMP='D:\Temp'; pnpm --filter @ga10/web exec tsc --noEmit
git add apps/web/src/server/reports/import/structure-document.ts apps/web/src/server/reports/import/structure-document.test.ts
git commit -m "feat(reports): text-LLM structurer (extracted doc -> validated RecognizedSpec + §19 log)"
```

---

## Task 7: Service `structureDocumentToSpec`

**Files:**
- Modify: `apps/web/src/server/services/report-import.service.ts`
- Modify: `apps/web/src/server/services/report-import.service.test.ts`

- [ ] **Step 1: Escribir el test que falla**

Append to `apps/web/src/server/services/report-import.service.test.ts`:

```ts
vi.mock('@/server/reports/import/extract-pdf', () => ({ extractPdf: vi.fn() }));
vi.mock('@/server/reports/import/extract-docx', () => ({ extractDocx: vi.fn() }));
vi.mock('@/server/reports/import/structure-document', () => ({ structureDocument: vi.fn() }));
```

(Place these `vi.mock` calls at the TOP of the file with the other `vi.mock` calls — hoisting requires them above imports conceptually; in practice put them next to the existing `vi.mock('@/server/reports/ai/template-recognizer', ...)`.)

Add imports near the top:

```ts
import * as extractPdfMod from '@/server/reports/import/extract-pdf';
import * as extractDocxMod from '@/server/reports/import/extract-docx';
import * as structureMod from '@/server/reports/import/structure-document';
import { structureDocumentToSpec } from './report-import.service';
```

Add tests inside the describe:

```ts
  it('structureDocumentToSpec(pdf) extracts via pdfjs, structures, and normalizes ids', async () => {
    vi.mocked(extractPdfMod.extractPdf).mockResolvedValue({ pageCount: 1, pages: [{ lines: [] }] });
    vi.mocked(structureMod.structureDocument).mockResolvedValue({
      pages: [{ size: 'A4', orientation: 'portrait', blocks: [
        { id: 'zzz', type: 'text', bbox: { x: 0, y: 0, w: 0.1, h: 0.1 }, role: 'body', confidence: 1 },
      ] }],
      palette: { primary: '#000', secondary: '#666', background: '#fff' },
      fontFamily: 'sans-serif',
      detectedVariables: [],
    });
    const out = await structureDocumentToSpec(ctx(), Buffer.from('x'), 'pdf', 5);
    expect(extractPdfMod.extractPdf).toHaveBeenCalledWith(expect.any(Buffer), 5);
    expect(structureMod.structureDocument).toHaveBeenCalledWith(expect.anything(), { format: 'pdf', pages: [{ lines: [] }] });
    expect(out.pages[0]!.blocks[0]!.id).toBe('p1b1'); // normalized
  });

  it('structureDocumentToSpec(docx) extracts via mammoth and structures', async () => {
    vi.mocked(extractDocxMod.extractDocx).mockResolvedValue({ html: '<h1>X</h1>' });
    vi.mocked(structureMod.structureDocument).mockResolvedValue({
      pages: [{ size: 'A4', orientation: 'portrait', blocks: [] }],
      palette: { primary: '#000', secondary: '#666', background: '#fff' },
      fontFamily: 'sans-serif',
      detectedVariables: [],
    });
    const out = await structureDocumentToSpec(ctx(), Buffer.from('x'), 'docx', 5);
    expect(extractDocxMod.extractDocx).toHaveBeenCalled();
    expect(structureMod.structureDocument).toHaveBeenCalledWith(expect.anything(), { format: 'docx', html: '<h1>X</h1>' });
    expect(out.pages).toHaveLength(1);
  });
```

- [ ] **Step 2: Correr y ver que falla**

Run: `$env:TEMP='D:\Temp'; $env:TMP='D:\Temp'; pnpm --filter @ga10/web test src/server/services/report-import.service.test.ts`
Expected: FAIL — `structureDocumentToSpec` no existe.

- [ ] **Step 3: Implementar la función en el service**

In `apps/web/src/server/services/report-import.service.ts`, add imports:

```ts
import { extractPdf } from '@/server/reports/import/extract-pdf';
import { extractDocx } from '@/server/reports/import/extract-docx';
import { structureDocument } from '@/server/reports/import/structure-document';
```

And the function:

```ts
export type DocFormat = 'pdf' | 'docx';

/** Extract (web-side, synchronous) + structure a PDF/DOCX buffer into a
 *  normalized RecognizedSpec. Mirrors recognizeImageToSpec for the text path. */
export async function structureDocumentToSpec(
  ctx: RequestContext,
  buffer: Buffer,
  format: DocFormat,
  maxPages: number,
): Promise<RecognizedSpec> {
  const spec =
    format === 'pdf'
      ? await structureDocument(ctx, { format: 'pdf', pages: (await extractPdf(buffer, maxPages)).pages })
      : await structureDocument(ctx, { format: 'docx', html: (await extractDocx(buffer)).html });
  return normalizeBlockIds(spec);
}
```

- [ ] **Step 4: Correr y ver que pasa**

Run: `$env:TEMP='D:\Temp'; $env:TMP='D:\Temp'; pnpm --filter @ga10/web test src/server/services/report-import.service.test.ts`
Expected: PASS (all existing + 2 new).

- [ ] **Step 5: Typecheck + commit**

```bash
$env:TEMP='D:\Temp'; $env:TMP='D:\Temp'; pnpm --filter @ga10/web exec tsc --noEmit
git commit -am "feat(reports): structureDocumentToSpec service (pdf/docx -> RecognizedSpec)"
```

---

## Task 8: Ruta `import-document` acepta PDF/DOCX

**Files:**
- Modify: `apps/web/src/app/api/reports/ai/import-document/route.ts`
- Modify: `apps/web/src/app/api/reports/ai/import-document/route.test.ts`

- [ ] **Step 1: Añadir tests que fallan**

Append to `apps/web/src/app/api/reports/ai/import-document/route.test.ts`. First extend the mock and imports at the top:

```ts
vi.mock('@/server/services/report-import.service', () => ({
  recognizeImageToSpec: vi.fn(),
  structureDocumentToSpec: vi.fn(),
}));
```

(Replace the existing single-fn mock with this two-fn mock; update the `import * as svc` usage accordingly.)

Add tests:

```ts
  it('routes a real PDF to structureDocumentToSpec', async () => {
    const { PDFDocument } = await import('pdf-lib');
    const d = await PDFDocument.create();
    d.addPage([595, 842]);
    const pdf = Buffer.from(await d.save());
    vi.mocked(svc.structureDocumentToSpec).mockResolvedValue(spec);
    const res = await handleImportDocument({ req: makeReq({ bytes: pdf, type: 'application/pdf' }), ctx, claims });
    expect(res.status).toBe(200);
    expect(svc.structureDocumentToSpec).toHaveBeenCalledWith(expect.anything(), expect.any(Buffer), 'pdf', expect.any(Number));
  });

  it('routes a real DOCX to structureDocumentToSpec', async () => {
    const { Document, Packer, Paragraph, TextRun } = await import('docx');
    const d = new Document({ sections: [{ children: [new Paragraph({ children: [new TextRun('x')] })] }] });
    const docx = await Packer.toBuffer(d);
    vi.mocked(svc.structureDocumentToSpec).mockResolvedValue(spec);
    // Build the request with a `.docx` filename so the zip-fallback detection
    // works even if file-type reports the OOXML as a generic zip.
    const fd = new FormData();
    fd.set('file', new File([new Uint8Array(docx)], 'report.docx', { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' }));
    const req = new Request('http://localhost/api/reports/ai/import-document', { method: 'POST', body: fd });
    const res = await handleImportDocument({ req, ctx, claims });
    expect(res.status).toBe(200);
    expect(svc.structureDocumentToSpec).toHaveBeenCalledWith(expect.anything(), expect.any(Buffer), 'docx', expect.any(Number));
  });

  it('still rejects an unsupported type (e.g. plain text)', async () => {
    const res = await handleImportDocument({ req: makeReq({ bytes: Buffer.from('hello world'), type: 'text/plain' }), ctx, claims });
    expect(res.status).toBe(400);
  });
```

(Ensure the existing image test still updates `svc.recognizeImageToSpec` and passes.)

- [ ] **Step 2: Correr y ver que falla**

Run: `$env:TEMP='D:\Temp'; $env:TMP='D:\Temp'; pnpm --filter @ga10/web test src/app/api/reports/ai/import-document/route.test.ts`
Expected: FAIL — pdf/docx currently rejected (not in ALLOWED_MIME) / structureDocumentToSpec not called.

- [ ] **Step 3: Extender la ruta**

Edit `apps/web/src/app/api/reports/ai/import-document/route.ts`. Replace the image-only validation + dispatch with format detection + dispatch. The new file body:

```ts
import { fromBuffer } from 'file-type';
import type { NextRequest } from 'next/server';
import { withAuth } from '@/server/http/with-auth';
import { json, error } from '@/server/http/response';
import { consumeRateLimit } from '@/server/http/rate-limit';
import { redis } from '@/server/redis';
import { HttpError } from '@/server/http/errors';
import type { RequestContext } from '@/server/http/context';
import type { AccessClaims } from '@/server/auth/jwt';
import { recognizeImageToSpec, structureDocumentToSpec } from '@/server/services/report-import.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const IMAGE_MIME = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/gif']);
const PDF_MIME = 'application/pdf';
const DOCX_MIME = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
const MAX_SIZE_BYTES = 10 * 1024 * 1024; // 10 MB
const MAX_PAGES = Math.max(1, Number(process.env.REPORT_IMPORT_MAX_PAGES) || 5);

type Detected = { kind: 'image'; mime: string } | { kind: 'pdf' } | { kind: 'docx' } | null;

function detectFormat(ft: { mime: string } | undefined, buffer: Buffer, fileName: string): Detected {
  if (!ft) return null;
  if (IMAGE_MIME.has(ft.mime)) return { kind: 'image', mime: ft.mime };
  if (ft.mime === PDF_MIME) return { kind: 'pdf' };
  if (ft.mime === DOCX_MIME) return { kind: 'docx' };
  // file-type v16 sometimes reports a docx as a generic zip; hedge on ext + PK magic.
  if (
    ft.mime === 'application/zip' &&
    fileName.toLowerCase().endsWith('.docx') &&
    buffer[0] === 0x50 && buffer[1] === 0x4b && buffer[2] === 0x03 && buffer[3] === 0x04
  ) {
    return { kind: 'docx' };
  }
  return null;
}

export async function handleImportDocument(
  { req, ctx, claims }: { req: NextRequest | Request; ctx: RequestContext; claims: AccessClaims | { sub: string } },
): Promise<Response> {
  const formData = await req.formData();
  const file = formData.get('file');
  if (!file || typeof file === 'string') return error(400, 'file_required');

  const blob = file as File;
  if (blob.size > MAX_SIZE_BYTES) return error(413, 'file_too_large', { maxBytes: MAX_SIZE_BYTES });

  const buffer = Buffer.from(await blob.arrayBuffer());
  const ft = await fromBuffer(buffer);
  const detected = detectFormat(ft, buffer, blob.name ?? '');
  if (!detected) {
    return error(400, 'invalid_file', { allowed: [...IMAGE_MIME, PDF_MIME, DOCX_MIME] });
  }

  try {
    const spec =
      detected.kind === 'image'
        ? await (ctx as RequestContext, recognizeImageToSpec(ctx as RequestContext, buffer.toString('base64'), detected.mime))
        : await structureDocumentToSpec(ctx as RequestContext, buffer, detected.kind, MAX_PAGES);
    return json({ spec });
  } catch (err) {
    if (err instanceof HttpError) {
      return error(err.status, err.code, process.env.NODE_ENV !== 'production' ? err.details : undefined);
    }
    const msg = err instanceof Error ? err.message : 'recognition_failed';
    return error(502, 'recognition_failed', process.env.NODE_ENV !== 'production' ? msg : undefined);
  }
}

export const POST = withAuth(async ({ req, ctx, claims }) => {
  await consumeRateLimit(redis, { name: 'reports:ai:import', points: 10, duration: 3600 }, claims.sub);
  return handleImportDocument({ req, ctx, claims });
}, { csrf: true, roles: [] });
```

NOTE: simplify the image branch — the `(ctx as RequestContext, ...)` comma expression above is ugly; write it cleanly as:

```ts
    const spec =
      detected.kind === 'image'
        ? await recognizeImageToSpec(ctx as RequestContext, buffer.toString('base64'), detected.mime)
        : await structureDocumentToSpec(ctx as RequestContext, buffer, detected.kind, MAX_PAGES);
```

(Use this clean version; the comma-expression line was illustrative only.)

- [ ] **Step 4: Correr y ver que pasa**

Run: `$env:TEMP='D:\Temp'; $env:TMP='D:\Temp'; pnpm --filter @ga10/web test src/app/api/reports/ai/import-document/route.test.ts`
Expected: PASS (existing image/magic-byte/no-file tests + 3 new pdf/docx/unsupported).

- [ ] **Step 5: Typecheck + commit**

```bash
$env:TEMP='D:\Temp'; $env:TMP='D:\Temp'; pnpm --filter @ga10/web exec tsc --noEmit
git commit -am "feat(reports): import-document route accepts PDF/DOCX (format detect + page cap + dispatch)"
```

---

## Task 9: Cliente — `accept` PDF/DOCX en el attach

**Files:**
- Modify: `apps/web/src/components/reports/designer/copilot/CopilotCommandBox.tsx`

- [ ] **Step 1: Ampliar el `accept` del file input**

In `apps/web/src/components/reports/designer/copilot/CopilotCommandBox.tsx`, find the hidden file input:

```tsx
<input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp,image/gif" style={{ display: 'none' }} onChange={onPickFile} />
```

Change the `accept` to also allow PDF and DOCX:

```tsx
<input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp,image/gif,application/pdf,.docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document" style={{ display: 'none' }} onChange={onPickFile} />
```

(No other change. The existing `CopilotCommandBox.test.tsx` still passes — it uses a PNG. The hook/flow are format-agnostic.)

- [ ] **Step 2: Verificar el test existente sigue verde + typecheck**

Run: `$env:TEMP='D:\Temp'; $env:TMP='D:\Temp'; pnpm --filter @ga10/web test src/components/reports/designer/copilot/CopilotCommandBox.test.tsx`
Expected: PASS (2 tests, unchanged).
Run: `$env:TEMP='D:\Temp'; $env:TMP='D:\Temp'; pnpm --filter @ga10/web exec tsc --noEmit` — 0 errores.

- [ ] **Step 3: Commit**

```bash
git commit -am "feat(reports): accept PDF/DOCX in the designer AI Assistant file picker"
```

---

## Task 10: Gate de verificación + docs

**Files:**
- Modify: `docs/superpowers/specs/2026-06-03-reports-document-import-to-template-design.md`

- [ ] **Step 1: Workspace typecheck**

Run: `$env:TEMP='D:\Temp'; $env:TMP='D:\Temp'; pnpm -w typecheck`
Expected: `apps/web` 0 errores. (El fallo pre-existente de `apps/worker` en `embedding.ts`/`bug-report-ai.job.ts` es ajeno — regístralo verbatim, NO lo arregles. Cualquier error en archivos de F2 SÍ se arregla.)

- [ ] **Step 2: Lint del módulo**

Run: `$env:TEMP='D:\Temp'; $env:TMP='D:\Temp'; pnpm --filter @ga10/web lint`
Expected: 0 ERRORES en los archivos nuevos de F2 (warnings de estilo aceptados). Arregla errores en nuestros archivos; los pre-existentes ajenos quedan fuera.

- [ ] **Step 3: Correr toda la suite de import (F1 + F2)**

Run:
```
$env:TEMP='D:\Temp'; $env:TMP='D:\Temp'; pnpm --filter @ga10/web test src/server/reports/import src/server/services/report-import.service.test.ts src/app/api/reports/ai/import-document src/components/reports/designer/copilot
```
Expected: todo verde (incluye extract-pdf, extract-docx, structure-document, service, route, copilot).

- [ ] **Step 4: Marcar F2 en el spec**

In `docs/superpowers/specs/2026-06-03-reports-document-import-to-template-design.md`, en "Plan incremental", prefija el bullet `- **F2 — PDF/Word (SÍNCRONO en web` con `✅ ` y añade al final ` (implementado — ver docs/superpowers/plans/2026-06-03-reports-document-import-f2-pdf-docx.md)`.

- [ ] **Step 5: Commit final**

```bash
git add docs/superpowers/specs/2026-06-03-reports-document-import-to-template-design.md
git commit -m "docs(reports): mark F2 (PDF/Word synchronous web) complete"
```

---

## Notas de riesgo

- **pdfjs en vitest/Node:** la legacy build (`pdfjs-dist/legacy/build/pdf.mjs`) es la Node-safe. Si el import `.mjs` falla en el entorno de test, probar `.js` (CJS). No requiere `canvas` para extracción de texto (solo para render, que NO hacemos).
- **Detección DOCX:** `file-type` v16 a veces reporta `application/zip` para un docx; el fallback por extensión + magic `PK` lo cubre (espejo de `parse-doc.job.ts`).
- **Tokens:** el structurer trunca el contenido (`slice(0, 24000)` PDF / `20000` DOCX) y el tope de páginas (`REPORT_IMPORT_MAX_PAGES`, default 5) acota costo/latencia. Documentos muy grandes → considerar el pipeline worker (diferido) en el futuro.
- **Latencia:** PDF/DOCX + LLM corre síncrono en la request (igual que la imagen en F1). Aceptable para el server Node de larga duración; el cliente LLM ya tiene `AI_TIMEOUT_MS`.
