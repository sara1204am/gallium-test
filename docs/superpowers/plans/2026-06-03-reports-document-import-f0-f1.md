# Importar documento → plantilla editable (F0 + F1: imagen end-to-end) — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Permitir que el usuario adjunte una imagen/captura de un reporte en el AI Assistant del diseñador, la IA detecte su estructura, el usuario la revise/corrija en un panel dedicado, y genere una plantilla editable (reemplazando el canvas actual o creando una plantilla nueva).

**Architecture:** El reconocimiento por visión (ya existente, `recognizeTemplate`) se refactoriza para emitir un artefacto unificado **`RecognizedSpec`** (bloques posicionados con bounding boxes normalizados 0..1). Un mapper determinista `buildCanvasFromRecognition` convierte ese spec en un `CanvasState` (escala bbox→pt, mapea tipo→`ElementType`, paleta→`theme`, resuelve solapamientos). El panel de revisión cliente edita el spec antes de generar. Aplicar = `REPLACE_CANVAS` (reemplazar) o crear `ReportTemplate` + navegar (nueva).

**Tech Stack:** Next.js 15 App Router + React 19, Zod (`@ga10/shared`), PrimeReact, next-intl, Vitest + React Testing Library, Prisma 6, OpenAI vision vía provider-policy (`runVision`).

**Alcance de este plan:** SOLO formato imagen (png/jpeg/webp/gif). PDF/Word, worker `analyze-document`, tabla `ReportDocumentImport`, `pdfjs-dist`, refinamiento IA y multi-página quedan para los planes F2–F5. No se toca el schema Prisma ni `apps/worker` en este incremento.

---

## File Structure

**Crear:**
- `packages/shared/src/schemas/recognized-spec.ts` — schema Zod + tipo `RecognizedSpec` (artefacto unificado).
- `packages/shared/src/schemas/recognized-spec.test.ts` — tests del schema.
- `apps/web/src/server/reports/import/recognition-to-canvas.ts` — mapper determinista `RecognizedSpec → CanvasState`.
- `apps/web/src/server/reports/import/recognition-to-canvas.test.ts` — tests del mapper.
- `apps/web/src/server/services/report-import.service.ts` — orquestación (recognize / generate / create-template).
- `apps/web/src/server/services/report-import.service.test.ts` — tests del service.
- `apps/web/src/app/api/reports/ai/import-document/route.ts` — recibe imagen → `RecognizedSpec`.
- `apps/web/src/app/api/reports/ai/import-document/route.test.ts` — tests del route.
- `apps/web/src/app/api/reports/ai/import-document/generate/route.ts` — `spec` editado → `CanvasState` (modo replace/create).
- `apps/web/src/app/api/reports/ai/import-document/generate/route.test.ts` — tests del route.
- `apps/web/src/components/reports/designer/copilot/useDocumentImport.ts` — hook máquina de estados del flujo de importación.
- `apps/web/src/components/reports/designer/copilot/DocumentImportReviewPanel.tsx` — panel de revisión dedicado.
- `apps/web/src/components/reports/designer/copilot/DocumentImportReviewPanel.test.tsx` — tests del panel.

**Modificar:**
- `packages/shared/src/index.ts` — exportar el nuevo schema.
- `apps/web/src/server/ai/prompts/report-recognizer.ts` — prompt emite `RecognizedSpec`.
- `apps/web/src/server/reports/ai/template-recognizer.ts` — valida/retorna `RecognizedSpec`.
- `apps/web/src/server/reports/ai/template-recognizer.test.ts` — fixtures al nuevo shape.
- `apps/web/src/components/reports/designer/copilot/CopilotCommandBox.tsx` — adjuntar archivo + montar panel.
- `apps/web/src/components/reports/designer/copilot/CopilotCommandBox.test.tsx` — (crear si no existe) test de adjuntar.
- `apps/web/messages/en.json` — namespace `reports.docImport`.
- `apps/web/package.json` — dependencia `file-type`.

---

## Task 1: Schema `RecognizedSpec` en `@ga10/shared`

**Files:**
- Create: `packages/shared/src/schemas/recognized-spec.ts`
- Create: `packages/shared/src/schemas/recognized-spec.test.ts`
- Modify: `packages/shared/src/index.ts:10`

- [ ] **Step 1: Escribir el test que falla**

Create `packages/shared/src/schemas/recognized-spec.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { recognizedSpecSchema } from './recognized-spec';

const valid = {
  pages: [
    {
      size: 'A4',
      orientation: 'portrait',
      blocks: [
        {
          id: 'b1',
          type: 'text',
          bbox: { x: 0.1, y: 0.05, w: 0.8, h: 0.06 },
          role: 'header',
          text: 'Reporte {{titulo}}',
          confidence: 0.9,
          style: { color: '#111111', fontSize: 18, align: 'center', fontWeight: 'bold' },
        },
      ],
    },
  ],
  palette: { primary: '#0a5', secondary: '#666', background: '#fff' },
  fontFamily: 'sans-serif',
  detectedVariables: ['titulo'],
};

describe('recognizedSpecSchema', () => {
  it('accepts a well-formed spec', () => {
    const r = recognizedSpecSchema.safeParse(valid);
    expect(r.success).toBe(true);
  });

  it('rejects a bbox value outside 0..1', () => {
    const bad = structuredClone(valid);
    bad.pages[0].blocks[0].bbox.w = 1.5;
    expect(recognizedSpecSchema.safeParse(bad).success).toBe(false);
  });

  it('rejects an unknown block type', () => {
    const bad = structuredClone(valid);
    (bad.pages[0].blocks[0] as { type: string }).type = 'spinner';
    expect(recognizedSpecSchema.safeParse(bad).success).toBe(false);
  });

  it('rejects stray top-level fields (strict)', () => {
    const bad = { ...structuredClone(valid), extra: 1 };
    expect(recognizedSpecSchema.safeParse(bad).success).toBe(false);
  });
});
```

- [ ] **Step 2: Correr el test para verque falla**

Run: `pnpm --filter @ga10/shared test src/schemas/recognized-spec.test.ts`
Expected: FAIL — `Cannot find module './recognized-spec'`.

- [ ] **Step 3: Implementar el schema**

Create `packages/shared/src/schemas/recognized-spec.ts`:

```ts
import { z } from 'zod';

// Unified intermediate artifact produced by document recognition (vision or, in
// later phases, text-structuring). Blocks carry NORMALIZED bounding boxes (0..1
// relative to the page) so a deterministic mapper can reproduce the original
// document's spatial layout at any page size. Block `type`s map 1:1 to the
// canvas ElementType (no 'fields'/'page-number' here — those aren't detected).

export const recognizedBlockTypeSchema = z.enum([
  'text',
  'table',
  'image',
  'qr',
  'signature',
  'chart',
  'barcode',
  'shape',
]);
export type RecognizedBlockType = z.infer<typeof recognizedBlockTypeSchema>;

const unit = z.number().min(0).max(1);

export const recognizedBboxSchema = z.object({
  x: unit,
  y: unit,
  w: unit,
  h: unit,
});

export const recognizedBlockStyleSchema = z.object({
  color: z.string().optional(),
  fontSize: z.number().positive().optional(),
  align: z.enum(['left', 'center', 'right', 'justify']).optional(),
  fontWeight: z.enum(['normal', 'bold']).optional(),
});

export const recognizedBlockSchema = z.object({
  id: z.string().min(1),
  type: recognizedBlockTypeSchema,
  bbox: recognizedBboxSchema,
  role: z.enum(['header', 'body', 'footer']),
  text: z.string().optional(),
  binding: z.string().optional(),
  confidence: z.number().min(0).max(1),
  style: recognizedBlockStyleSchema.optional(),
});
export type RecognizedBlock = z.infer<typeof recognizedBlockSchema>;

export const recognizedPageSchema = z.object({
  size: z.enum(['A4', 'A3', 'A5', 'Letter', 'Legal']),
  orientation: z.enum(['portrait', 'landscape']),
  blocks: z.array(recognizedBlockSchema),
});
export type RecognizedPage = z.infer<typeof recognizedPageSchema>;

export const recognizedSpecSchema = z
  .object({
    pages: z.array(recognizedPageSchema).min(1),
    palette: z.object({
      primary: z.string(),
      secondary: z.string(),
      background: z.string(),
    }),
    fontFamily: z.string(),
    detectedVariables: z.array(z.string()),
  })
  .strict();
export type RecognizedSpec = z.infer<typeof recognizedSpecSchema>;
```

- [ ] **Step 4: Exportar desde el barrel**

In `packages/shared/src/index.ts`, add after line 10 (`export * from './schemas/report-canvas';`):

```ts
export * from './schemas/recognized-spec';
```

- [ ] **Step 5: Correr el test para verque pasa**

Run: `pnpm --filter @ga10/shared test src/schemas/recognized-spec.test.ts`
Expected: PASS (4 tests).

- [ ] **Step 6: Commit**

```bash
git add packages/shared/src/schemas/recognized-spec.ts packages/shared/src/schemas/recognized-spec.test.ts packages/shared/src/index.ts
git commit -m "feat(reports): RecognizedSpec — unified document-import artifact schema"
```

---

## Task 2: Mapper `buildCanvasFromRecognition` (escala + tipos + estilos)

**Files:**
- Create: `apps/web/src/server/reports/import/recognition-to-canvas.ts`
- Create: `apps/web/src/server/reports/import/recognition-to-canvas.test.ts`

- [ ] **Step 1: Escribir el test que falla**

Create `apps/web/src/server/reports/import/recognition-to-canvas.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import type { RecognizedSpec } from '@ga10/shared';
import { buildCanvasFromRecognition } from './recognition-to-canvas';

function spec(over: Partial<RecognizedSpec> = {}): RecognizedSpec {
  return {
    pages: [
      {
        size: 'A4',
        orientation: 'portrait',
        blocks: [
          {
            id: 'b1',
            type: 'text',
            bbox: { x: 0.1, y: 0.1, w: 0.5, h: 0.05 },
            role: 'header',
            text: 'Título {{titulo}}',
            confidence: 0.9,
            style: { color: '#222', fontSize: 16, align: 'center', fontWeight: 'bold' },
          },
        ],
      },
    ],
    palette: { primary: '#0a5', secondary: '#666', background: '#fff' },
    fontFamily: 'serif',
    detectedVariables: ['titulo'],
    ...over,
  };
}

describe('buildCanvasFromRecognition', () => {
  it('produces a schemaVersion-1 canvas with one page per spec page', () => {
    const canvas = buildCanvasFromRecognition(spec());
    expect(canvas.schemaVersion).toBe(1);
    expect(canvas.pages).toHaveLength(1);
    expect(canvas.pages[0].size).toBe('A4');
    expect(canvas.pages[0].orientation).toBe('portrait');
    expect(canvas.selectedPageId).toBe(canvas.pages[0].id);
  });

  it('scales normalized bbox to A4 points (595x842)', () => {
    const el = buildCanvasFromRecognition(spec()).pages[0].elements[0];
    expect(el.x).toBe(Math.round(0.1 * 595));
    expect(el.y).toBe(Math.round(0.1 * 842));
    expect(el.w).toBe(Math.round(0.5 * 595));
    expect(el.h).toBe(Math.round(0.05 * 842));
  });

  it('maps block type 1:1 to ElementType and copies text into props.content', () => {
    const el = buildCanvasFromRecognition(spec()).pages[0].elements[0];
    expect(el.type).toBe('text');
    expect(el.props.content).toBe('Título {{titulo}}');
    expect(el.locked).toBe(false);
    expect(el.visible).toBe(true);
  });

  it('maps style (align->textAlign) and theme from palette/fontFamily', () => {
    const canvas = buildCanvasFromRecognition(spec());
    const el = canvas.pages[0].elements[0];
    expect(el.style).toMatchObject({ color: '#222', fontSize: 16, textAlign: 'center', fontWeight: 'bold' });
    expect(canvas.theme).toEqual({ primaryColor: '#0a5', fontFamily: 'serif' });
  });

  it('swaps dimensions for landscape pages', () => {
    const canvas = buildCanvasFromRecognition(
      spec({ pages: [{ size: 'A4', orientation: 'landscape', blocks: [] }] }),
    );
    const el = buildCanvasFromRecognition(
      spec({
        pages: [
          { size: 'A4', orientation: 'landscape', blocks: [
            { id: 'b1', type: 'text', bbox: { x: 0, y: 0, w: 1, h: 1 }, role: 'body', confidence: 1 },
          ] },
        ],
      }),
    ).pages[0].elements[0];
    expect(canvas.pages[0].orientation).toBe('landscape');
    expect(el.w).toBe(842); // width is the long edge in landscape
  });
});
```

- [ ] **Step 2: Correr el test para verque falla**

Run: `pnpm --filter @ga10/web test src/server/reports/import/recognition-to-canvas.test.ts`
Expected: FAIL — `Cannot find module './recognition-to-canvas'`.

- [ ] **Step 3: Implementar el mapper**

Create `apps/web/src/server/reports/import/recognition-to-canvas.ts`:

```ts
import type {
  CanvasElement,
  CanvasPage,
  CanvasState,
  ElementStyle,
  PageOrientation,
  PageSize,
  RecognizedBlock,
  RecognizedSpec,
} from '@ga10/shared';

// Portrait point dimensions per page size (1pt = 1/72in). Landscape swaps them.
const PAGE_PT: Record<PageSize, { width: number; height: number }> = {
  A4: { width: 595, height: 842 },
  A3: { width: 842, height: 1191 },
  A5: { width: 420, height: 595 },
  Letter: { width: 612, height: 792 },
  Legal: { width: 612, height: 1008 },
};

const DEFAULT_MARGINS = { top: 36, right: 36, bottom: 36, left: 36 };

export function pageDimensions(size: PageSize, orientation: PageOrientation): { width: number; height: number } {
  const base = PAGE_PT[size];
  return orientation === 'landscape' ? { width: base.height, height: base.width } : base;
}

function mapStyle(style: RecognizedBlock['style']): ElementStyle | undefined {
  if (!style) return undefined;
  const out: ElementStyle = {};
  if (style.color) out.color = style.color;
  if (style.fontSize) out.fontSize = style.fontSize;
  if (style.fontWeight) out.fontWeight = style.fontWeight;
  if (style.align) out.textAlign = style.align;
  return out;
}

function blockToElement(block: RecognizedBlock, dims: { width: number; height: number }): CanvasElement {
  const props: Record<string, unknown> =
    block.type === 'text' ? { content: block.text ?? '' } : block.type === 'table' ? { columns: [] } : {};

  const el: CanvasElement = {
    id: block.id,
    type: block.type,
    x: Math.round(block.bbox.x * dims.width),
    y: Math.round(block.bbox.y * dims.height),
    w: Math.round(block.bbox.w * dims.width),
    h: Math.round(block.bbox.h * dims.height),
    locked: false,
    visible: true,
    props,
  };
  if (block.binding) el.binding = block.binding;
  const style = mapStyle(block.style);
  if (style) el.style = style;
  return el;
}

/**
 * Deterministically convert a RecognizedSpec into an editable CanvasState,
 * preserving the source document's spatial layout (normalized bbox -> points).
 * Geometry is rounded to integer points; the optional overlap pass is added in
 * Task 3.
 */
export function buildCanvasFromRecognition(spec: RecognizedSpec): CanvasState {
  const pages: CanvasPage[] = spec.pages.map((page, i) => {
    const dims = pageDimensions(page.size, page.orientation);
    return {
      id: `page-${i + 1}`,
      size: page.size,
      orientation: page.orientation,
      margins: { ...DEFAULT_MARGINS },
      elements: page.blocks.map((b) => blockToElement(b, dims)),
    };
  });

  return {
    schemaVersion: 1,
    pages,
    selectedPageId: pages[0]?.id ?? null,
    selectedElementIds: [],
    theme: { primaryColor: spec.palette.primary, fontFamily: spec.fontFamily },
  };
}
```

- [ ] **Step 4: Correr el test para verque pasa**

Run: `pnpm --filter @ga10/web test src/server/reports/import/recognition-to-canvas.test.ts`
Expected: PASS (5 tests).

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/server/reports/import/recognition-to-canvas.ts apps/web/src/server/reports/import/recognition-to-canvas.test.ts
git commit -m "feat(reports): deterministic RecognizedSpec -> CanvasState mapper"
```

---

## Task 3: Mapper — resolución de solapamientos + clamp a la página

**Files:**
- Modify: `apps/web/src/server/reports/import/recognition-to-canvas.ts`
- Modify: `apps/web/src/server/reports/import/recognition-to-canvas.test.ts`

- [ ] **Step 1: Añadir el test que falla**

Append these tests inside the `describe('buildCanvasFromRecognition', ...)` block in `recognition-to-canvas.test.ts`:

```ts
  it('pushes an overlapping later block below the earlier one (reading order)', () => {
    const canvas = buildCanvasFromRecognition(
      spec({
        pages: [
          {
            size: 'A4',
            orientation: 'portrait',
            blocks: [
              { id: 'a', type: 'text', bbox: { x: 0.1, y: 0.1, w: 0.4, h: 0.1 }, role: 'body', confidence: 1 },
              { id: 'b', type: 'text', bbox: { x: 0.1, y: 0.12, w: 0.4, h: 0.1 }, role: 'body', confidence: 1 },
            ],
          },
        ],
      }),
    );
    const [a, b] = canvas.pages[0].elements;
    expect(b.y).toBeGreaterThanOrEqual(a.y + a.h);
  });

  it('clamps an element that exceeds the page bounds back inside the page', () => {
    const canvas = buildCanvasFromRecognition(
      spec({
        pages: [
          {
            size: 'A4',
            orientation: 'portrait',
            blocks: [
              { id: 'a', type: 'image', bbox: { x: 0.9, y: 0.95, w: 0.3, h: 0.2 }, role: 'body', confidence: 1 },
            ],
          },
        ],
      }),
    );
    const el = canvas.pages[0].elements[0];
    expect(el.x + el.w).toBeLessThanOrEqual(595);
    expect(el.y + el.h).toBeLessThanOrEqual(842);
  });
```

- [ ] **Step 2: Correr el test para verque falla**

Run: `pnpm --filter @ga10/web test src/server/reports/import/recognition-to-canvas.test.ts`
Expected: FAIL — overlap/clamp assertions fail (b.y < a.y + a.h; element exceeds bounds).

- [ ] **Step 3: Implementar clamp + overlap**

In `recognition-to-canvas.ts`, add these helpers above `buildCanvasFromRecognition`:

```ts
function clampToPage(el: CanvasElement, dims: { width: number; height: number }): void {
  el.w = Math.min(el.w, dims.width);
  el.h = Math.min(el.h, dims.height);
  el.x = Math.max(0, Math.min(el.x, dims.width - el.w));
  el.y = Math.max(0, Math.min(el.y, dims.height - el.h));
}

function overlaps(a: CanvasElement, b: CanvasElement): boolean {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
}

// Reading-order overlap resolution: each element that intersects an already
// placed one is pushed straight down to just below the lowest intersecting box.
function resolveOverlaps(elements: CanvasElement[], dims: { width: number; height: number }): void {
  const placed: CanvasElement[] = [];
  for (const el of elements) {
    let moved = true;
    while (moved) {
      moved = false;
      for (const p of placed) {
        if (overlaps(el, p)) {
          el.y = p.y + p.h;
          moved = true;
        }
      }
    }
    clampToPage(el, dims);
    placed.push(el);
  }
}
```

Then, inside `buildCanvasFromRecognition`, replace the `elements:` line of the `.map` with a built+resolved array:

```ts
  const pages: CanvasPage[] = spec.pages.map((page, i) => {
    const dims = pageDimensions(page.size, page.orientation);
    const elements = page.blocks.map((b) => blockToElement(b, dims));
    elements.forEach((el) => clampToPage(el, dims));
    resolveOverlaps(elements, dims);
    return {
      id: `page-${i + 1}`,
      size: page.size,
      orientation: page.orientation,
      margins: { ...DEFAULT_MARGINS },
      elements,
    };
  });
```

- [ ] **Step 4: Correr el test para verque pasa**

Run: `pnpm --filter @ga10/web test src/server/reports/import/recognition-to-canvas.test.ts`
Expected: PASS (7 tests).

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/server/reports/import/recognition-to-canvas.ts apps/web/src/server/reports/import/recognition-to-canvas.test.ts
git commit -m "feat(reports): clamp + reading-order overlap resolution in import mapper"
```

---

## Task 4: Prompt de visión emite `RecognizedSpec`

**Files:**
- Modify: `apps/web/src/server/ai/prompts/report-recognizer.ts`

- [ ] **Step 1: Reemplazar el contenido del prompt**

Replace the ENTIRE content of `apps/web/src/server/ai/prompts/report-recognizer.ts` with:

```ts
export const TEMPLATE_RECOGNITION_SYSTEM = `You are a document-layout analysis expert. Analyze the provided document image and extract its structure as a normalized, editable report template spec.

Respond ONLY with a valid JSON object. No prose, no markdown fences, no explanation outside the JSON.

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
- "binding" is optional: include it only when the block clearly maps to a data field (e.g. a labelled value). Use dot paths like "persona.nombre".
- Put any dynamic field as {{variableName}} inside "text", and also list the bare names in "detectedVariables".
- "confidence" is a fraction in [0,1] (1 = certain).
- "style" and "text" are optional. Omit "style" if nothing distinctive was detected.
- Use "orientation": "landscape" when the document is wider than tall.
- Detect at most the page(s) visible in the image.`;

export const TEMPLATE_RECOGNITION_USER = `Analyze this document image and return the RecognizedSpec JSON. Identify header/body/footer regions, text blocks, tables, images, signatures, QR/barcodes, and dynamic data fields, each with a normalized bbox.`;
```

- [ ] **Step 2: Verificar typecheck del prompt (sin imports, solo strings)**

Run: `pnpm --filter @ga10/web exec tsc --noEmit -p tsconfig.json`
Expected: PASS (prompt file is plain string constants; this verifies nothing else broke). If it surfaces errors only in `template-recognizer.ts` (consumes the old shape), they are fixed in Task 5.

- [ ] **Step 3: Commit**

```bash
git add apps/web/src/server/ai/prompts/report-recognizer.ts
git commit -m "feat(reports): recognizer prompt emits normalized RecognizedSpec"
```

---

## Task 5: `recognizeTemplate` valida y retorna `RecognizedSpec`

**Files:**
- Modify: `apps/web/src/server/reports/ai/template-recognizer.ts`
- Modify: `apps/web/src/server/reports/ai/template-recognizer.test.ts`

- [ ] **Step 1: Actualizar el test al nuevo shape**

Open `apps/web/src/server/reports/ai/template-recognizer.test.ts`. Replace the mocked `runVision` resolved value and the result assertions so the fixture is a valid `RecognizedSpec`. The fixture the mock returns as `text` must be the JSON string below, and assertions check the parsed spec:

```ts
const SPEC_JSON = JSON.stringify({
  pages: [
    {
      size: 'A4',
      orientation: 'portrait',
      blocks: [
        { id: 'b1', type: 'text', bbox: { x: 0.1, y: 0.05, w: 0.8, h: 0.06 }, role: 'header', text: 'Hola {{nombre}}', confidence: 0.9 },
      ],
    },
  ],
  palette: { primary: '#000', secondary: '#666', background: '#fff' },
  fontFamily: 'sans-serif',
  detectedVariables: ['nombre'],
});
```

Within the success test, set the mock and assert:

```ts
vi.mocked(policy.runVision).mockResolvedValue({ text: SPEC_JSON, model: 'gpt-4o', usage: { inputTokens: 10, outputTokens: 20 } });

const result = await recognizeTemplate(ctx, 'AAAA', 'image/png');
expect(result.pages[0].blocks[0].type).toBe('text');
expect(result.detectedVariables).toEqual(['nombre']);
expect(result.palette.primary).toBe('#000');
```

Keep the existing test that asserts a malformed/non-JSON model response throws `BadRequestError` — only change the variable name expectation if it referenced `canvasJson` (replace any `canvasJson` reference with the new spec fields). Keep the `ai_prompt_log` write assertion as-is.

- [ ] **Step 2: Correr el test para verque falla**

Run: `pnpm --filter @ga10/web test src/server/reports/ai/template-recognizer.test.ts`
Expected: FAIL — `recognizeTemplate` still validates with the old `recognitionSchema` and returns `RecognitionResult`.

- [ ] **Step 3: Refactorizar `template-recognizer.ts`**

In `apps/web/src/server/reports/ai/template-recognizer.ts`:

Replace the local `recognitionSchema` + `RecognitionResult` (lines 22–36) with an import and re-typed return. Change the import block at the top to add:

```ts
import { recognizedSpecSchema, type RecognizedSpec } from '@ga10/shared';
```

Delete the local `const recognitionSchema = z.object({...});` and `export type RecognitionResult = z.infer<typeof recognitionSchema>;`. (Keep the `import { z } from 'zod';` only if still used elsewhere in the file; if not, remove it.)

Change the function signature return type and the final validation to use the shared schema:

```ts
export async function recognizeTemplate(
  ctx: RequestContext,
  imageBase64: string,
  mimeType: string,
): Promise<RecognizedSpec> {
  // ...unchanged: startedAt, runVision call, logPrompt, cleaned, JSON.parse...

  const result = recognizedSpecSchema.safeParse(parsedJson);
  if (!result.success) {
    throw new BadRequestError('recognition_invalid_shape', result.error.flatten());
  }
  return result.data;
}
```

Leave the `runVision` call, `logPrompt`, JSON-fence cleaning, and `BadRequestError('recognition_invalid_json')` logic exactly as they are.

- [ ] **Step 4: Correr el test para verque pasa**

Run: `pnpm --filter @ga10/web test src/server/reports/ai/template-recognizer.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/server/reports/ai/template-recognizer.ts apps/web/src/server/reports/ai/template-recognizer.test.ts
git commit -m "refactor(reports): recognizeTemplate returns validated RecognizedSpec"
```

---

## Task 6: Service `report-import.service.ts`

**Files:**
- Create: `apps/web/src/server/services/report-import.service.ts`
- Create: `apps/web/src/server/services/report-import.service.test.ts`

- [ ] **Step 1: Escribir el test que falla**

Create `apps/web/src/server/services/report-import.service.test.ts`:

```ts
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { RecognizedSpec } from '@ga10/shared';

vi.mock('@/server/reports/ai/template-recognizer', () => ({ recognizeTemplate: vi.fn() }));

import * as recognizer from '@/server/reports/ai/template-recognizer';
import {
  generateCanvasFromSpec,
  createTemplateFromSpec,
  recognizeImageToSpec,
} from './report-import.service';

const spec: RecognizedSpec = {
  pages: [
    { size: 'A4', orientation: 'portrait', blocks: [
      { id: 'b1', type: 'text', bbox: { x: 0.1, y: 0.1, w: 0.5, h: 0.05 }, role: 'header', text: 'X {{a}}', confidence: 1 },
    ] },
  ],
  palette: { primary: '#0a5', secondary: '#666', background: '#fff' },
  fontFamily: 'serif',
  detectedVariables: ['a'],
};

function ctx() {
  return {
    prisma: { reportTemplate: { create: vi.fn().mockResolvedValue({ id: 'tpl-1' }) } },
    user: { id: 'u1', officeIds: ['o1'] },
    logger: { warn: vi.fn() },
  } as unknown as Parameters<typeof createTemplateFromSpec>[0];
}

describe('report-import.service', () => {
  beforeEach(() => vi.mocked(recognizer.recognizeTemplate).mockReset());

  it('recognizeImageToSpec delegates to recognizeTemplate', async () => {
    vi.mocked(recognizer.recognizeTemplate).mockResolvedValue(spec);
    const out = await recognizeImageToSpec(ctx(), 'AAAA', 'image/png');
    expect(out).toBe(spec);
    expect(recognizer.recognizeTemplate).toHaveBeenCalledWith(expect.anything(), 'AAAA', 'image/png');
  });

  it('generateCanvasFromSpec returns a CanvasState built by the mapper', () => {
    const canvas = generateCanvasFromSpec(spec);
    expect(canvas.schemaVersion).toBe(1);
    expect(canvas.pages[0].elements[0].type).toBe('text');
  });

  it('createTemplateFromSpec persists canvas + parameters from detectedVariables', async () => {
    const c = ctx();
    const canvas = generateCanvasFromSpec(spec);
    const res = await createTemplateFromSpec(c, canvas, spec, 'Mi plantilla');
    expect(res.templateId).toBe('tpl-1');
    const arg = vi.mocked(c.prisma.reportTemplate.create).mock.calls[0][0].data;
    expect(arg.name).toBe('Mi plantilla');
    expect(arg.ownerId).toBe('u1');
    expect(arg.parameters).toEqual([{ name: 'a', type: 'string' }]);
  });
});
```

- [ ] **Step 2: Correr el test para verque falla**

Run: `pnpm --filter @ga10/web test src/server/services/report-import.service.test.ts`
Expected: FAIL — `Cannot find module './report-import.service'`.

- [ ] **Step 3: Implementar el service**

Create `apps/web/src/server/services/report-import.service.ts`:

```ts
import type { CanvasState, ParameterDef, RecognizedSpec } from '@ga10/shared';
import type { RequestContext } from '@/server/http/context';
import { recognizeTemplate } from '@/server/reports/ai/template-recognizer';
import { buildCanvasFromRecognition } from '@/server/reports/import/recognition-to-canvas';

/** Recognize an uploaded image into a RecognizedSpec (vision path). */
export async function recognizeImageToSpec(
  ctx: RequestContext,
  imageBase64: string,
  mimeType: string,
): Promise<RecognizedSpec> {
  return recognizeTemplate(ctx, imageBase64, mimeType);
}

/** Deterministically build an editable canvas from a (possibly user-edited) spec. */
export function generateCanvasFromSpec(spec: RecognizedSpec): CanvasState {
  return buildCanvasFromRecognition(spec);
}

function detectedToParameters(spec: RecognizedSpec): ParameterDef[] {
  return spec.detectedVariables.map((name) => ({ name, type: 'string' as const }));
}

/** Persist a new draft ReportTemplate from a generated canvas + spec metadata. */
export async function createTemplateFromSpec(
  ctx: RequestContext,
  canvas: CanvasState,
  spec: RecognizedSpec,
  name: string,
): Promise<{ templateId: string }> {
  const id = crypto.randomUUID();
  const created = await ctx.prisma.reportTemplate.create({
    data: {
      id,
      name,
      slug: `template-${id}`,
      category: 'general',
      tags: [],
      version: '1.0',
      engine: 'auto',
      canvasJson: canvas as unknown as Parameters<typeof ctx.prisma.reportTemplate.create>[0]['data']['canvasJson'],
      datasources: [],
      parameters: detectedToParameters(spec) as unknown as Parameters<typeof ctx.prisma.reportTemplate.create>[0]['data']['parameters'],
      ownerId: ctx.user?.id ?? '',
      updatedAt: Date.now() / 1000,
    },
  });
  return { templateId: created.id };
}
```

- [ ] **Step 4: Correr el test para verque pasa**

Run: `pnpm --filter @ga10/web test src/server/services/report-import.service.test.ts`
Expected: PASS (3 tests).

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/server/services/report-import.service.ts apps/web/src/server/services/report-import.service.test.ts
git commit -m "feat(reports): report-import service (recognize/generate/create-template)"
```

---

## Task 7: Dependencia `file-type` + route `import-document` (imagen)

**Files:**
- Modify: `apps/web/package.json`
- Create: `apps/web/src/app/api/reports/ai/import-document/route.ts`
- Create: `apps/web/src/app/api/reports/ai/import-document/route.test.ts`

- [ ] **Step 1: Añadir la dependencia `file-type`**

Run: `pnpm --filter @ga10/web add file-type`
Expected: `file-type` appears under `dependencies` in `apps/web/package.json`.

- [ ] **Step 2: Escribir el test que falla**

Create `apps/web/src/app/api/reports/ai/import-document/route.test.ts`:

```ts
import { describe, expect, it, vi, beforeEach } from 'vitest';
import type { RecognizedSpec } from '@ga10/shared';

vi.mock('@/server/services/report-import.service', () => ({ recognizeImageToSpec: vi.fn() }));
vi.mock('@/server/http/rate-limit', () => ({ consumeRateLimit: vi.fn().mockResolvedValue(undefined) }));

import * as svc from '@/server/services/report-import.service';
import { handleImportDocument } from './route';

const spec: RecognizedSpec = {
  pages: [{ size: 'A4', orientation: 'portrait', blocks: [] }],
  palette: { primary: '#000', secondary: '#666', background: '#fff' },
  fontFamily: 'sans-serif',
  detectedVariables: [],
};

// 1x1 transparent PNG (valid magic bytes).
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);

function makeReq(file: { bytes: Buffer; type: string } | null): Request {
  const fd = new FormData();
  if (file) fd.set('file', new File([file.bytes], 'r.png', { type: file.type }));
  return new Request('http://localhost/api/reports/ai/import-document', { method: 'POST', body: fd });
}

const ctx = { user: { id: 'u1' } } as never;
const claims = { sub: 'u1' } as never;

describe('POST import-document', () => {
  beforeEach(() => vi.mocked(svc.recognizeImageToSpec).mockReset());

  it('returns the spec for a valid PNG', async () => {
    vi.mocked(svc.recognizeImageToSpec).mockResolvedValue(spec);
    const res = await handleImportDocument({ req: makeReq({ bytes: PNG, type: 'image/png' }), ctx, claims });
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ spec: { fontFamily: 'sans-serif' } });
  });

  it('rejects a PDF magic-byte mismatch (claims png, is pdf)', async () => {
    const fakePdf = Buffer.from('%PDF-1.4\n%fake', 'utf8');
    const res = await handleImportDocument({ req: makeReq({ bytes: fakePdf, type: 'image/png' }), ctx, claims });
    expect(res.status).toBe(400);
  });

  it('returns 400 when no file is present', async () => {
    const res = await handleImportDocument({ req: makeReq(null), ctx, claims });
    expect(res.status).toBe(400);
  });
});
```

- [ ] **Step 3: Correr el test para verque falla**

Run: `pnpm --filter @ga10/web test src/app/api/reports/ai/import-document/route.test.ts`
Expected: FAIL — `Cannot find module './route'` / `handleImportDocument` undefined.

- [ ] **Step 4: Implementar el route**

Create `apps/web/src/app/api/reports/ai/import-document/route.ts`:

```ts
import { fileTypeFromBuffer } from 'file-type';
import { withAuth } from '@/server/http/with-auth';
import { json, error } from '@/server/http/response';
import { consumeRateLimit } from '@/server/http/rate-limit';
import { redis } from '@/server/redis';
import { HttpError } from '@/server/http/errors';
import type { RequestContext } from '@/server/http/context';
import { recognizeImageToSpec } from '@/server/services/report-import.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// F1: image formats only. PDF/DOCX are handled by the worker pipeline in F2.
const ALLOWED_MIME = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/gif']);
const MAX_SIZE_BYTES = 10 * 1024 * 1024; // 10 MB

// Exported for unit testing without the auth/CSRF wrapper.
export async function handleImportDocument(
  { req, ctx, claims }: { req: Request; ctx: RequestContext; claims: { sub: string } },
): Promise<Response> {
  const formData = await req.formData();
  const file = formData.get('file');
  if (!file || typeof file === 'string') return error(400, 'file_required');

  const blob = file as File;
  if (blob.size > MAX_SIZE_BYTES) return error(413, 'file_too_large', { maxBytes: MAX_SIZE_BYTES });

  const buffer = Buffer.from(await blob.arrayBuffer());

  // Magic-byte validation (rules/security.md): trust the bytes, not the label.
  const ft = await fileTypeFromBuffer(buffer);
  if (!ft || !ALLOWED_MIME.has(ft.mime)) {
    return error(400, 'invalid_file', { allowed: [...ALLOWED_MIME] });
  }

  try {
    const spec = await recognizeImageToSpec(ctx, buffer.toString('base64'), ft.mime);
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

- [ ] **Step 5: Correr el test para verque pasa**

Run: `pnpm --filter @ga10/web test src/app/api/reports/ai/import-document/route.test.ts`
Expected: PASS (3 tests).

- [ ] **Step 6: Commit**

```bash
git add apps/web/package.json pnpm-lock.yaml apps/web/src/app/api/reports/ai/import-document/route.ts apps/web/src/app/api/reports/ai/import-document/route.test.ts
git commit -m "feat(reports): import-document route (image) with magic-byte validation"
```

---

## Task 8: Route `import-document/generate` (modo replace/create)

**Files:**
- Create: `apps/web/src/app/api/reports/ai/import-document/generate/route.ts`
- Create: `apps/web/src/app/api/reports/ai/import-document/generate/route.test.ts`

- [ ] **Step 1: Escribir el test que falla**

Create `apps/web/src/app/api/reports/ai/import-document/generate/route.test.ts`:

```ts
import { describe, expect, it, vi, beforeEach } from 'vitest';

vi.mock('@/server/services/report-import.service', () => ({
  generateCanvasFromSpec: vi.fn(),
  createTemplateFromSpec: vi.fn(),
}));

import * as svc from '@/server/services/report-import.service';
import { handleGenerate } from './route';

const spec = {
  pages: [{ size: 'A4', orientation: 'portrait', blocks: [] }],
  palette: { primary: '#000', secondary: '#666', background: '#fff' },
  fontFamily: 'sans-serif',
  detectedVariables: [],
};
const canvas = { schemaVersion: 1, pages: [{ id: 'page-1', size: 'A4', orientation: 'portrait', margins: { top: 36, right: 36, bottom: 36, left: 36 }, elements: [] }], selectedPageId: 'page-1', selectedElementIds: [] };

function req(body: unknown): Request {
  return new Request('http://localhost/x', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
}
const ctx = { user: { id: 'u1' } } as never;

describe('POST import-document/generate', () => {
  beforeEach(() => { vi.mocked(svc.generateCanvasFromSpec).mockReset(); vi.mocked(svc.createTemplateFromSpec).mockReset(); });

  it('mode=replace returns only the canvas', async () => {
    vi.mocked(svc.generateCanvasFromSpec).mockReturnValue(canvas as never);
    const res = await handleGenerate({ req: req({ spec, mode: 'replace' }), ctx });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ canvasState: canvas });
    expect(svc.createTemplateFromSpec).not.toHaveBeenCalled();
  });

  it('mode=create persists and returns templateId', async () => {
    vi.mocked(svc.generateCanvasFromSpec).mockReturnValue(canvas as never);
    vi.mocked(svc.createTemplateFromSpec).mockResolvedValue({ templateId: 'tpl-9' });
    const res = await handleGenerate({ req: req({ spec, mode: 'create', templateName: 'Doc' }), ctx });
    expect(await res.json()).toEqual({ canvasState: canvas, templateId: 'tpl-9' });
  });

  it('rejects an invalid spec (400)', async () => {
    const res = await handleGenerate({ req: req({ spec: { pages: [] }, mode: 'replace' }), ctx });
    expect(res.status).toBe(400);
  });
});
```

- [ ] **Step 2: Correr el test para verque falla**

Run: `pnpm --filter @ga10/web test src/app/api/reports/ai/import-document/generate/route.test.ts`
Expected: FAIL — `Cannot find module './route'`.

- [ ] **Step 3: Implementar el route**

Create `apps/web/src/app/api/reports/ai/import-document/generate/route.ts`:

```ts
import { z } from 'zod';
import { recognizedSpecSchema } from '@ga10/shared';
import { withAuth } from '@/server/http/with-auth';
import { json, error } from '@/server/http/response';
import type { RequestContext } from '@/server/http/context';
import { generateCanvasFromSpec, createTemplateFromSpec } from '@/server/services/report-import.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const bodySchema = z
  .object({
    spec: recognizedSpecSchema,
    mode: z.enum(['replace', 'create']),
    templateName: z.string().min(1).max(120).optional(),
  })
  .strict();

export async function handleGenerate({ req, ctx }: { req: Request; ctx: RequestContext }): Promise<Response> {
  const parsed = bodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return error(400, 'invalid_body', parsed.error.flatten());

  const { spec, mode, templateName } = parsed.data;
  const canvasState = generateCanvasFromSpec(spec);

  if (mode === 'create') {
    const { templateId } = await createTemplateFromSpec(ctx, canvasState, spec, templateName ?? 'Documento importado');
    return json({ canvasState, templateId });
  }
  return json({ canvasState });
}

export const POST = withAuth(async ({ req, ctx }) => handleGenerate({ req, ctx }), { csrf: true, roles: [] });
```

- [ ] **Step 4: Correr el test para verque pasa**

Run: `pnpm --filter @ga10/web test src/app/api/reports/ai/import-document/generate/route.test.ts`
Expected: PASS (3 tests).

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/app/api/reports/ai/import-document/generate/route.ts apps/web/src/app/api/reports/ai/import-document/generate/route.test.ts
git commit -m "feat(reports): import-document/generate route (replace | create modes)"
```

---

## Task 9: i18n — namespace `reports.docImport`

**Files:**
- Modify: `apps/web/messages/en.json`

- [ ] **Step 1: Añadir el bloque de traducciones**

In `apps/web/messages/en.json`, inside the top-level `"reports"` object, add a new sibling namespace next to `"copilot"` (around line 4262):

```json
"docImport": {
  "attach": "Import document",
  "attachHint": "Drop an image/screenshot here or click to upload",
  "analyzing": "Analyzing document…",
  "reviewTitle": "Review detected structure",
  "blockType": "Type",
  "blockText": "Content",
  "confidence": "Confidence",
  "delete": "Remove block",
  "modeReplace": "Replace current report",
  "modeCreate": "Create new template",
  "generate": "Generate template",
  "cancel": "Cancel",
  "error": "Could not analyze the document",
  "empty": "No blocks detected"
},
```

- [ ] **Step 2: Propagar a los 6 locales restantes**

Run: `pnpm --filter @ga10/web i18n:sync`
Expected: `[TODO]`-prefixed `docImport` stubs added to `es/fr/de/it/pt/ar.json`.
(If the script name differs, use the `add-translation-key` skill to propagate the `reports.docImport` keys to all 7 locales.)

- [ ] **Step 3: Commit**

```bash
git add apps/web/messages/*.json
git commit -m "i18n(reports): docImport panel strings + locale propagation"
```

---

## Task 10: Hook `useDocumentImport`

**Files:**
- Create: `apps/web/src/components/reports/designer/copilot/useDocumentImport.ts`
- Create: `apps/web/src/components/reports/designer/copilot/useDocumentImport.test.ts`

- [ ] **Step 1: Escribir el test que falla**

Create `apps/web/src/components/reports/designer/copilot/useDocumentImport.test.ts`:

```ts
// @vitest-environment jsdom
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';
import { useDocumentImport } from './useDocumentImport';

const SPEC = {
  pages: [{ size: 'A4', orientation: 'portrait', blocks: [
    { id: 'b1', type: 'text', bbox: { x: 0.1, y: 0.1, w: 0.5, h: 0.05 }, role: 'header', text: 'X', confidence: 1 },
    { id: 'b2', type: 'image', bbox: { x: 0.1, y: 0.3, w: 0.2, h: 0.1 }, role: 'body', confidence: 1 },
  ] }],
  palette: { primary: '#000', secondary: '#666', background: '#fff' },
  fontFamily: 'sans-serif',
  detectedVariables: [],
};

beforeEach(() => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: async () => ({ spec: SPEC }) }));
});
afterEach(() => vi.restoreAllMocks());

const png = new File([Buffer.from('x')], 'r.png', { type: 'image/png' });

describe('useDocumentImport', () => {
  it('moves idle -> analyzing -> review and stores the spec', async () => {
    const { result } = renderHook(() => useDocumentImport());
    expect(result.current.status).toBe('idle');
    await act(async () => { await result.current.analyze(png); });
    await waitFor(() => expect(result.current.status).toBe('review'));
    expect(result.current.spec?.pages[0].blocks).toHaveLength(2);
  });

  it('deleteBlock removes a block from the working spec', async () => {
    const { result } = renderHook(() => useDocumentImport());
    await act(async () => { await result.current.analyze(png); });
    await waitFor(() => expect(result.current.status).toBe('review'));
    act(() => result.current.deleteBlock('b1'));
    expect(result.current.spec?.pages[0].blocks.map((b) => b.id)).toEqual(['b2']);
  });

  it('setBlockType reclassifies a block', async () => {
    const { result } = renderHook(() => useDocumentImport());
    await act(async () => { await result.current.analyze(png); });
    await waitFor(() => expect(result.current.status).toBe('review'));
    act(() => result.current.setBlockType('b2', 'qr'));
    expect(result.current.spec?.pages[0].blocks.find((b) => b.id === 'b2')?.type).toBe('qr');
  });

  it('reset returns to idle and clears the spec', async () => {
    const { result } = renderHook(() => useDocumentImport());
    await act(async () => { await result.current.analyze(png); });
    await waitFor(() => expect(result.current.status).toBe('review'));
    act(() => result.current.reset());
    expect(result.current.status).toBe('idle');
    expect(result.current.spec).toBeNull();
  });
});
```

- [ ] **Step 2: Correr el test para verque falla**

Run: `pnpm --filter @ga10/web test src/components/reports/designer/copilot/useDocumentImport.test.ts`
Expected: FAIL — `Cannot find module './useDocumentImport'`.

- [ ] **Step 3: Implementar el hook**

Create `apps/web/src/components/reports/designer/copilot/useDocumentImport.ts`:

```ts
'use client';
import { useCallback, useState } from 'react';
import type { CanvasState, RecognizedBlockType, RecognizedSpec } from '@ga10/shared';

export type ImportStatus = 'idle' | 'analyzing' | 'review' | 'generating' | 'error';
export type ApplyMode = 'replace' | 'create';

interface GenerateResult {
  canvasState: CanvasState;
  templateId?: string;
}

export interface UseDocumentImport {
  status: ImportStatus;
  spec: RecognizedSpec | null;
  errorCode: string | null;
  analyze: (file: File, instruction?: string) => Promise<void>;
  deleteBlock: (id: string) => void;
  setBlockType: (id: string, type: RecognizedBlockType) => void;
  generate: (mode: ApplyMode, templateName?: string) => Promise<GenerateResult | null>;
  reset: () => void;
}

function mapBlocks(spec: RecognizedSpec, fn: (id: string) => boolean | RecognizedBlockType, mode: 'delete' | 'type', id: string): RecognizedSpec {
  return {
    ...spec,
    pages: spec.pages.map((p) => ({
      ...p,
      blocks:
        mode === 'delete'
          ? p.blocks.filter((b) => b.id !== id)
          : p.blocks.map((b) => (b.id === id ? { ...b, type: fn(id) as RecognizedBlockType } : b)),
    })),
  };
}

export function useDocumentImport(): UseDocumentImport {
  const [status, setStatus] = useState<ImportStatus>('idle');
  const [spec, setSpec] = useState<RecognizedSpec | null>(null);
  const [errorCode, setErrorCode] = useState<string | null>(null);

  const analyze = useCallback(async (file: File) => {
    setStatus('analyzing');
    setErrorCode(null);
    try {
      const fd = new FormData();
      fd.set('file', file);
      const res = await fetch('/api/reports/ai/import-document', { method: 'POST', credentials: 'include', body: fd });
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { error?: { code?: string } };
        throw new Error(body.error?.code ?? `error_${res.status}`);
      }
      const data = (await res.json()) as { spec: RecognizedSpec };
      setSpec(data.spec);
      setStatus('review');
    } catch (err) {
      setErrorCode(err instanceof Error ? err.message : 'error');
      setStatus('error');
    }
  }, []);

  const deleteBlock = useCallback((id: string) => {
    setSpec((s) => (s ? mapBlocks(s, () => true, 'delete', id) : s));
  }, []);

  const setBlockType = useCallback((id: string, type: RecognizedBlockType) => {
    setSpec((s) => (s ? mapBlocks(s, () => type, 'type', id) : s));
  }, []);

  const generate = useCallback(
    async (mode: ApplyMode, templateName?: string): Promise<GenerateResult | null> => {
      if (!spec) return null;
      setStatus('generating');
      try {
        const res = await fetch('/api/reports/ai/import-document/generate', {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ spec, mode, templateName }),
        });
        if (!res.ok) {
          const body = (await res.json().catch(() => ({}))) as { error?: { code?: string } };
          throw new Error(body.error?.code ?? `error_${res.status}`);
        }
        return (await res.json()) as GenerateResult;
      } catch (err) {
        setErrorCode(err instanceof Error ? err.message : 'error');
        setStatus('error');
        return null;
      }
    },
    [spec],
  );

  const reset = useCallback(() => {
    setStatus('idle');
    setSpec(null);
    setErrorCode(null);
  }, []);

  return { status, spec, errorCode, analyze, deleteBlock, setBlockType, generate, reset };
}
```

- [ ] **Step 4: Correr el test para verque pasa**

Run: `pnpm --filter @ga10/web test src/components/reports/designer/copilot/useDocumentImport.test.ts`
Expected: PASS (4 tests).

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/components/reports/designer/copilot/useDocumentImport.ts apps/web/src/components/reports/designer/copilot/useDocumentImport.test.ts
git commit -m "feat(reports): useDocumentImport hook (analyze/edit/generate state machine)"
```

---

## Task 11: Componente `DocumentImportReviewPanel`

**Files:**
- Create: `apps/web/src/components/reports/designer/copilot/DocumentImportReviewPanel.tsx`
- Create: `apps/web/src/components/reports/designer/copilot/DocumentImportReviewPanel.test.tsx`

- [ ] **Step 1: Escribir el test que falla**

Create `apps/web/src/components/reports/designer/copilot/DocumentImportReviewPanel.test.tsx`:

```tsx
// @vitest-environment jsdom
import { describe, expect, it, vi, afterEach } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactElement } from 'react';
import enMessages from '../../../../../messages/en.json';
import type { RecognizedSpec } from '@ga10/shared';
import { DocumentImportReviewPanel } from './DocumentImportReviewPanel';

afterEach(() => cleanup());

const spec: RecognizedSpec = {
  pages: [{ size: 'A4', orientation: 'portrait', blocks: [
    { id: 'b1', type: 'text', bbox: { x: 0.1, y: 0.1, w: 0.5, h: 0.05 }, role: 'header', text: 'Título', confidence: 0.9 },
    { id: 'b2', type: 'image', bbox: { x: 0.1, y: 0.3, w: 0.2, h: 0.1 }, role: 'body', confidence: 0.6 },
  ] }],
  palette: { primary: '#000', secondary: '#666', background: '#fff' },
  fontFamily: 'sans-serif',
  detectedVariables: [],
};

function renderPanel(ui: ReactElement) {
  return render(<NextIntlClientProvider locale="en" messages={enMessages}>{ui}</NextIntlClientProvider>);
}

describe('DocumentImportReviewPanel', () => {
  it('renders one row per detected block', () => {
    renderPanel(<DocumentImportReviewPanel spec={spec} onDeleteBlock={vi.fn()} onSetBlockType={vi.fn()} onGenerate={vi.fn()} onCancel={vi.fn()} busy={false} />);
    expect(screen.getByText('Título')).toBeInTheDocument();
    expect(screen.getAllByRole('row')).toHaveLength(2);
  });

  it('calls onDeleteBlock with the block id', () => {
    const onDeleteBlock = vi.fn();
    renderPanel(<DocumentImportReviewPanel spec={spec} onDeleteBlock={onDeleteBlock} onSetBlockType={vi.fn()} onGenerate={vi.fn()} onCancel={vi.fn()} busy={false} />);
    fireEvent.click(screen.getAllByLabelText(enMessages.reports.docImport.delete)[0]);
    expect(onDeleteBlock).toHaveBeenCalledWith('b1');
  });

  it('calls onGenerate with the chosen mode', () => {
    const onGenerate = vi.fn();
    renderPanel(<DocumentImportReviewPanel spec={spec} onDeleteBlock={vi.fn()} onSetBlockType={vi.fn()} onGenerate={onGenerate} onCancel={vi.fn()} busy={false} />);
    fireEvent.click(screen.getByText(enMessages.reports.docImport.modeCreate));
    fireEvent.click(screen.getByText(enMessages.reports.docImport.generate));
    expect(onGenerate).toHaveBeenCalledWith('create');
  });
});
```

- [ ] **Step 2: Correr el test para verque falla**

Run: `pnpm --filter @ga10/web test src/components/reports/designer/copilot/DocumentImportReviewPanel.test.tsx`
Expected: FAIL — `Cannot find module './DocumentImportReviewPanel'`.

- [ ] **Step 3: Implementar el componente**

Create `apps/web/src/components/reports/designer/copilot/DocumentImportReviewPanel.tsx`:

```tsx
'use client';
import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { Button } from 'primereact/button';
import type { RecognizedBlockType, RecognizedSpec } from '@ga10/shared';
import type { ApplyMode } from './useDocumentImport';

const BLOCK_TYPES: RecognizedBlockType[] = ['text', 'table', 'image', 'qr', 'signature', 'chart', 'barcode', 'shape'];

interface Props {
  spec: RecognizedSpec;
  busy: boolean;
  onDeleteBlock: (id: string) => void;
  onSetBlockType: (id: string, type: RecognizedBlockType) => void;
  onGenerate: (mode: ApplyMode) => void;
  onCancel: () => void;
}

export function DocumentImportReviewPanel({ spec, busy, onDeleteBlock, onSetBlockType, onGenerate, onCancel }: Props) {
  const t = useTranslations('reports.docImport');
  const [mode, setMode] = useState<ApplyMode>('replace');
  const blocks = spec.pages.flatMap((p) => p.blocks);

  return (
    <div style={{ padding: 12, borderBottom: '1px solid var(--color-border)', background: 'var(--color-surface, #fff)' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
        <strong style={{ fontSize: 13 }}>{t('reviewTitle')}</strong>
        <Button text size="small" icon="pi pi-times" aria-label={t('cancel')} onClick={onCancel} disabled={busy} />
      </div>

      {blocks.length === 0 ? (
        <p style={{ fontSize: 12, color: 'var(--color-text-secondary)' }}>{t('empty')}</p>
      ) : (
        <table style={{ width: '100%', fontSize: 12, borderCollapse: 'collapse' }}>
          <tbody>
            {blocks.map((b) => (
              <tr key={b.id} role="row" style={{ borderTop: '1px solid var(--color-border)' }}>
                <td style={{ padding: '4px 6px' }}>
                  <select
                    aria-label={t('blockType')}
                    value={b.type}
                    disabled={busy}
                    onChange={(e) => onSetBlockType(b.id, e.target.value as RecognizedBlockType)}
                  >
                    {BLOCK_TYPES.map((tp) => (
                      <option key={tp} value={tp}>{tp}</option>
                    ))}
                  </select>
                </td>
                <td style={{ padding: '4px 6px', maxWidth: 200, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {b.text ?? ''}
                </td>
                <td style={{ padding: '4px 6px', color: b.confidence < 0.5 ? 'var(--color-danger, #ef4444)' : 'var(--color-text-secondary)' }}>
                  {Math.round(b.confidence * 100)}%
                </td>
                <td style={{ padding: '4px 6px' }}>
                  <Button text size="small" icon="pi pi-trash" aria-label={t('delete')} disabled={busy} onClick={() => onDeleteBlock(b.id)} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 10 }}>
        <Button
          size="small"
          outlined={mode !== 'replace'}
          label={t('modeReplace')}
          disabled={busy}
          onClick={() => setMode('replace')}
        />
        <Button
          size="small"
          outlined={mode !== 'create'}
          label={t('modeCreate')}
          disabled={busy}
          onClick={() => setMode('create')}
        />
        <span style={{ flex: 1 }} />
        <Button
          size="small"
          icon={busy ? 'pi pi-spin pi-spinner' : 'pi pi-check'}
          label={t('generate')}
          disabled={busy || blocks.length === 0}
          onClick={() => onGenerate(mode)}
        />
      </div>
    </div>
  );
}
```

- [ ] **Step 4: Correr el test para verque pasa**

Run: `pnpm --filter @ga10/web test src/components/reports/designer/copilot/DocumentImportReviewPanel.test.tsx`
Expected: PASS (3 tests).

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/components/reports/designer/copilot/DocumentImportReviewPanel.tsx apps/web/src/components/reports/designer/copilot/DocumentImportReviewPanel.test.tsx
git commit -m "feat(reports): DocumentImportReviewPanel (review/reclassify/apply-mode)"
```

---

## Task 12: Integrar adjuntar archivo en `CopilotCommandBox`

**Files:**
- Modify: `apps/web/src/components/reports/designer/copilot/CopilotCommandBox.tsx`
- Create: `apps/web/src/components/reports/designer/copilot/CopilotCommandBox.test.tsx`

- [ ] **Step 1: Escribir el test que falla**

Create `apps/web/src/components/reports/designer/copilot/CopilotCommandBox.test.tsx`:

```tsx
// @vitest-environment jsdom
import { describe, expect, it, vi, afterEach, beforeEach } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactElement } from 'react';
import enMessages from '../../../../../messages/en.json';
import type { CanvasState } from '@ga10/shared';
import { CopilotCommandBox } from './CopilotCommandBox';

const SPEC = {
  pages: [{ size: 'A4', orientation: 'portrait', blocks: [
    { id: 'b1', type: 'text', bbox: { x: 0.1, y: 0.1, w: 0.5, h: 0.05 }, role: 'header', text: 'Hi', confidence: 1 },
  ] }],
  palette: { primary: '#000', secondary: '#666', background: '#fff' },
  fontFamily: 'sans-serif',
  detectedVariables: [],
};
const CANVAS: CanvasState = { schemaVersion: 1, pages: [{ id: 'page-1', size: 'A4', orientation: 'portrait', margins: { top: 36, right: 36, bottom: 36, left: 36 }, elements: [] }], selectedPageId: 'page-1', selectedElementIds: [] };

beforeEach(() => {
  vi.stubGlobal('fetch', vi.fn((url: string) => {
    if (String(url).endsWith('/import-document')) return Promise.resolve({ ok: true, json: async () => ({ spec: SPEC }) });
    if (String(url).endsWith('/generate')) return Promise.resolve({ ok: true, json: async () => ({ canvasState: CANVAS }) });
    return Promise.resolve({ ok: true, json: async () => ({}) });
  }));
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

function renderBox(onApply = vi.fn()) {
  return render(
    <NextIntlClientProvider locale="en" messages={enMessages}>
      <CopilotCommandBox canvasState={CANVAS} onApply={onApply} />
    </NextIntlClientProvider>,
  );
}

describe('CopilotCommandBox file import', () => {
  it('opens the review panel after a file is selected and analyzed', async () => {
    renderBox();
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    const file = new File([Buffer.from('x')], 'r.png', { type: 'image/png' });
    fireEvent.change(input, { target: { files: [file] } });
    await waitFor(() => expect(screen.getByText(enMessages.reports.docImport.reviewTitle)).toBeInTheDocument());
  });

  it('applies the generated canvas on Replace + Generate', async () => {
    const onApply = vi.fn();
    renderBox(onApply);
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    fireEvent.change(input, { target: { files: [new File([Buffer.from('x')], 'r.png', { type: 'image/png' })] } });
    await waitFor(() => screen.getByText(enMessages.reports.docImport.generate));
    fireEvent.click(screen.getByText(enMessages.reports.docImport.generate));
    await waitFor(() => expect(onApply).toHaveBeenCalledWith(CANVAS));
  });
});
```

- [ ] **Step 2: Correr el test para verque falla**

Run: `pnpm --filter @ga10/web test src/components/reports/designer/copilot/CopilotCommandBox.test.tsx`
Expected: FAIL — no file input rendered / review panel never appears.

- [ ] **Step 3: Integrar el hook + panel en `CopilotCommandBox`**

Edit `apps/web/src/components/reports/designer/copilot/CopilotCommandBox.tsx`. Add imports below the existing ones:

```ts
import { useRef } from 'react';
import { useDocumentImport, type ApplyMode } from './useDocumentImport';
import { DocumentImportReviewPanel } from './DocumentImportReviewPanel';
```

(Adjust the existing `import { useState } from 'react';` to `import { useRef, useState } from 'react';` and remove the duplicate `useRef` import line if your editor flags it — keep a single React import.)

Inside the component body, after the existing `useState` hooks, wire the import hook:

```ts
  const di = useDocumentImport();
  const fileRef = useRef<HTMLInputElement>(null);

  function onPickFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (file) void di.analyze(file, command.trim() || undefined);
  }

  async function onGenerate(mode: ApplyMode) {
    const res = await di.generate(mode);
    if (!res) return;
    if (mode === 'create' && res.templateId) {
      window.location.assign(`/reports/designer/${res.templateId}`);
      return;
    }
    onApply(res.canvasState);
    di.reset();
    setCommand('');
  }
```

Then change the returned JSX. Wrap the existing bar in a fragment and render the panel when in review/generating. Replace the top-level `return ( <div ...> ... </div> );` with:

```tsx
  return (
    <>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '6px 10px', borderBottom: '1px solid var(--color-border)', background: 'var(--color-surface, #fff)', flexShrink: 0 }}>
        <i className="pi pi-sparkles" style={{ color: 'var(--color-primary)', fontSize: 14 }} />
        <input
          type="text"
          value={command}
          onChange={(e) => setCommand(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') void run(); }}
          placeholder={t('placeholder')}
          disabled={loading}
          style={{ flex: 1, height: 30, fontSize: 13, padding: '0 10px', border: '1px solid var(--color-border)', borderRadius: 6, background: 'var(--color-bg)' }}
        />
        {feedback && <span style={{ fontSize: 11, color: feedbackColor, whiteSpace: 'nowrap' }}>{feedback.text}</span>}
        <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp,image/gif" style={{ display: 'none' }} onChange={onPickFile} />
        <Button
          icon={di.status === 'analyzing' ? 'pi pi-spin pi-spinner' : 'pi pi-paperclip'}
          size="small"
          text
          aria-label={dt('attach')}
          disabled={loading || di.status === 'analyzing'}
          onClick={() => fileRef.current?.click()}
        />
        <Button
          label={t('send')}
          icon={loading ? 'pi pi-spin pi-spinner' : 'pi pi-send'}
          size="small"
          disabled={loading || !command.trim()}
          onClick={() => void run()}
        />
      </div>
      {(di.status === 'review' || di.status === 'generating') && di.spec && (
        <DocumentImportReviewPanel
          spec={di.spec}
          busy={di.status === 'generating'}
          onDeleteBlock={di.deleteBlock}
          onSetBlockType={di.setBlockType}
          onGenerate={(mode) => void onGenerate(mode)}
          onCancel={di.reset}
        />
      )}
    </>
  );
```

Add the second translations namespace near the existing `const t = useTranslations('reports.copilot');`:

```ts
  const dt = useTranslations('reports.docImport');
```

- [ ] **Step 4: Correr el test para verque pasa**

Run: `pnpm --filter @ga10/web test src/components/reports/designer/copilot/CopilotCommandBox.test.tsx`
Expected: PASS (2 tests).

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/components/reports/designer/copilot/CopilotCommandBox.tsx apps/web/src/components/reports/designer/copilot/CopilotCommandBox.test.tsx
git commit -m "feat(reports): file attach + review panel wired into the designer AI Assistant"
```

---

## Task 13: Gate de verificación + docs

**Files:**
- Modify: `apps/web/src/components/reports/designer/copilot/` (no code — verification only)
- Modify: `docs/superpowers/specs/2026-06-03-reports-document-import-to-template-design.md` (mark F1 done)

- [ ] **Step 1: Typecheck del workspace**

Run: `pnpm -w typecheck`
Expected: 0 errores. (If `RecognitionResult` is referenced anywhere else, grep `rg "RecognitionResult"` and update those callers to `RecognizedSpec`; the only known consumer was `recognize-template/route.ts` — which still compiles since it returns `json(result)` of the new shape. Confirm no other importer breaks.)

- [ ] **Step 2: Lint del módulo de reportes**

Run: `pnpm --filter @ga10/web lint`
Expected: 0 errores en los archivos nuevos/modificados (warnings de estilo aceptados).

- [ ] **Step 3: Correr toda la suite de reports import**

Run:
```
pnpm --filter @ga10/shared test src/schemas/recognized-spec.test.ts
pnpm --filter @ga10/web test src/server/reports/import src/server/services/report-import.service.test.ts src/app/api/reports/ai/import-document src/components/reports/designer/copilot
```
Expected: todos verdes.

- [ ] **Step 4: Marcar F1 como completado en el spec**

In `docs/superpowers/specs/2026-06-03-reports-document-import-to-template-design.md`, under "Plan incremental", change the `F1` bullet to prefix `✅ ` and append ` (implementado — ver docs/superpowers/plans/2026-06-03-reports-document-import-f0-f1.md)`.

- [ ] **Step 5: Commit final**

```bash
git add docs/superpowers/specs/2026-06-03-reports-document-import-to-template-design.md
git commit -m "docs(reports): mark F1 (image end-to-end) complete"
```

---

## Notas para F2+ (fuera de alcance de este plan)

- **F2:** worker `analyze-document` (pdfjs-dist texto+posiciones + mammoth DOCX), route acepta `application/pdf` + DOCX, estructuración por LLM-texto en web, tabla Prisma `ReportDocumentImport` para persistir el job/result, tope de páginas configurable, progreso por WebSocket.
- **F3:** overlay de bbox sobre el preview del original, edición de bbox, sugerencias de binding contra datasources, aplicar paleta/theme y `detectedVariables`→parámetros editables.
- **F4:** botón "Refinar con IA" (presets Modernizar/Optimizar/Reorganizar/Legibilidad/Corporativo + texto libre) sobre el spec, re-render del preview.
- **F5:** virus-scan job en upload, rate-limits afinados, e2e Playwright (subir PDF→revisar→generar→diseñador), actualizar AGENTS.md del módulo.
```
