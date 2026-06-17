# Importar documento → plantilla editable (F4: Refinar con IA) — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Añadir un botón "Refinar con IA" al panel de revisión del import de documentos: toma el `RecognizedSpec` (ya corregido por el usuario) + una instrucción (preset o texto libre), llama a un LLM de texto que devuelve un spec mejorado (mismo shape, validado), y re-renderiza el panel.

**Architecture:** Reusa el `RecognizedSpec` (F1) y `llm().complete()` (cliente de texto vía provider-policy). Nuevo: un prompt de refinamiento, una función de servicio `refineSpec` (§19-compliant: log a `ai_prompt_log` + validación Zod), una ruta `POST .../import-document/refine`, un método `refine()` en el hook + estado `refining`, y la UI (presets + texto libre) en el panel. El `previewImage` NO cambia (el documento original es el mismo; solo se re-renderiza el spec). Los presets viven en el cliente (UX); el endpoint toma instrucción libre.

**Tech Stack:** Next.js route (runtime nodejs), `llm().complete()` (text), Zod (`recognizedSpecSchema` de `@ga10/shared`), PrimeReact, next-intl, Vitest + RTL.

**Alcance:** SOLO el refinamiento con IA. NO toca el mapper/generate/schema/recognición. Reusa el panel y el hook de F1/F2. (F3 — overlay visual rico — es un plan aparte, posterior.)

---

## Contratos verificados (anclas)

- `llm()` de `@/server/ai/client`: `llm().complete({ system, user, json?, maxTokens? }) → Promise<{ text, model, usage? }>`. El JSON viene en `.text`; quitar fences. NO loguea (lo hace el caller).
- §19 logging: patrón `logPrompt` fire-and-forget a `ctx.prisma.ai_prompt_log.create` (ver `apps/web/src/server/reports/ai/template-recognizer.ts`).
- `recognizedSpecSchema` + `RecognizedSpec` de `@ga10/shared`.
- Service `apps/web/src/server/services/report-import.service.ts` ya tiene `normalizeBlockIds(spec)` (reusar tras refinar, por si el LLM duplica ids), `RequestContext`, `recognizedSpecSchema` importados.
- Ruta hermana `import-document/route.ts`: `withAuth(handler, { csrf:true, roles:[] })`, `consumeRateLimit(redis, { name:'reports:ai:import', points:10, duration:3600 }, claims.sub)`, `json`/`error`, handler `{ req: NextRequest|Request, ctx, claims }` → `Promise<NextResponse>`.
- Hook `useDocumentImport.ts`: estado `status` (union), `spec`, `setSpec`/`setStatus`/`setErrorCode`, y ya importa `getCsrfToken` de `@/lib/api/client` (fix F2b) — reusar para el header CSRF del refine.
- Panel `DocumentImportReviewPanel.tsx`: props `{ spec, busy, onDeleteBlock, onSetBlockType, onGenerate, onCancel }`. i18n `reports.docImport`.

---

## File Structure

**Crear:**
- `apps/web/src/server/ai/prompts/report-spec-refine.ts` — prompt del refinamiento.
- `apps/web/src/app/api/reports/ai/import-document/refine/route.ts` — ruta refine (+test).

**Modificar:**
- `apps/web/src/server/services/report-import.service.ts` — `refineSpec(ctx, spec, instruction)` (+test).
- `apps/web/src/components/reports/designer/copilot/useDocumentImport.ts` — `refine()` + `refining` (+test).
- `apps/web/src/components/reports/designer/copilot/DocumentImportReviewPanel.tsx` — UI refine (+test).
- `apps/web/src/components/reports/designer/copilot/CopilotCommandBox.tsx` — wire `onRefine`/`refining`.
- `apps/web/messages/en.json` — claves `reports.docImport` de refine.

---

## Task 1: Prompt de refinamiento

**Files:**
- Create: `apps/web/src/server/ai/prompts/report-spec-refine.ts`

- [ ] **Step 1: Crear el prompt**

Create `apps/web/src/server/ai/prompts/report-spec-refine.ts`:

```ts
// Refine an existing RecognizedSpec per a user instruction. The LLM returns an
// improved spec of the SAME shape (validated downstream by recognizedSpecSchema).

export const SPEC_REFINE_SYSTEM = `You are a report-template layout editor. You receive an existing report-template spec (RecognizedSpec) and a user instruction, and you return an IMPROVED spec.

Respond ONLY with a valid JSON object of the SAME shape you received. No prose, no markdown fences.

Shape:
{ "pages": [{ "size": "A4", "orientation": "portrait", "blocks": [{ "id", "type", "bbox": { "x", "y", "w", "h" }, "role", "text?", "binding?", "confidence", "style?" }] }], "palette": { "primary", "secondary", "background" }, "fontFamily", "detectedVariables": [] }

Rules:
- "type" MUST stay within: text, table, image, qr, signature, chart, barcode, shape.
- "role" MUST be header|body|footer. bbox x/y/w/h are FRACTIONS in [0,1]. Keep blocks non-overlapping where possible.
- PRESERVE the user's content: keep each block's "text" and "binding" unless the instruction explicitly asks to change them. Keep block "id" for blocks you keep.
- Apply the instruction (e.g. modernize, optimize spacing, reorganize, improve readability, corporate guidelines) by adjusting positions/sizes/styles/palette/fontFamily — NEVER invent fake data or new variables.
- Return the FULL spec (every page and block you keep), not a diff. confidence stays in [0,1].`;

export function buildRefineUser(spec: unknown, instruction: string): string {
  return `Instruction: ${instruction}\n\nCurrent spec:\n${JSON.stringify(spec)}`;
}
```

- [ ] **Step 2: Typecheck + commit**

```bash
$env:TEMP='D:\Temp'; $env:TMP='D:\Temp'; pnpm --filter @ga10/web exec tsc --noEmit
git add apps/web/src/server/ai/prompts/report-spec-refine.ts
git commit -m "feat(reports): spec-refine LLM prompt"
```

---

## Task 2: Servicio `refineSpec`

**Files:**
- Modify: `apps/web/src/server/services/report-import.service.ts`
- Modify: `apps/web/src/server/services/report-import.service.test.ts`

- [ ] **Step 1: Escribir el test que falla**

Append to `apps/web/src/server/services/report-import.service.test.ts`:

```ts
vi.mock('@/server/ai/client', () => ({ llm: vi.fn() }));
```

(Place at the top with the other `vi.mock` calls.) Add imports + a fixture near the top:

```ts
import { llm } from '@/server/ai/client';
import { refineSpec } from './report-import.service';

const REFINED_JSON = JSON.stringify({
  pages: [{ size: 'A4', orientation: 'portrait', blocks: [
    { id: 'b1', type: 'text', bbox: { x: 0.1, y: 0.05, w: 0.8, h: 0.06 }, role: 'header', text: 'Hola {{nombre}}', confidence: 0.9 },
  ] }],
  palette: { primary: '#111', secondary: '#666', background: '#fff' },
  fontFamily: 'sans-serif',
  detectedVariables: ['nombre'],
});

function specFixture() {
  return {
    pages: [{ size: 'A4' as const, orientation: 'portrait' as const, blocks: [
      { id: 'zzz', type: 'text' as const, bbox: { x: 0.1, y: 0.05, w: 0.8, h: 0.06 }, role: 'header' as const, text: 'Hola {{nombre}}', confidence: 0.9 },
    ] }],
    palette: { primary: '#000', secondary: '#666', background: '#fff' },
    fontFamily: 'serif',
    detectedVariables: ['nombre'],
  };
}
```

Add tests inside the describe:

```ts
  it('refineSpec calls the LLM, validates the response, normalizes ids, and logs spend', async () => {
    const complete = vi.fn().mockResolvedValue({ text: '```json\n' + REFINED_JSON + '\n```', model: 'gpt-4o', usage: { inputTokens: 8, outputTokens: 12 } });
    vi.mocked(llm).mockReturnValue({ complete } as never);
    const c = ctx();
    const out = await refineSpec(c, specFixture(), 'Modernize the design');
    expect(complete).toHaveBeenCalledWith(expect.objectContaining({ json: true }));
    expect(out.pages[0]!.blocks[0]!.id).toBe('p1b1'); // normalized
    expect(out.palette.primary).toBe('#111');
    expect(c.prisma.ai_prompt_log.create).toHaveBeenCalled(); // §19
  });

  it('refineSpec throws BadRequestError when the model returns a malformed spec', async () => {
    const complete = vi.fn().mockResolvedValue({ text: '{"pages": []}', model: 'gpt-4o' });
    vi.mocked(llm).mockReturnValue({ complete } as never);
    await expect(refineSpec(ctx(), specFixture(), 'x')).rejects.toThrow();
  });
```

IMPORTANT: the existing `ctx()` factory in this test file must expose `prisma.ai_prompt_log.create` (a vi.fn). If it doesn't, extend the existing `ctx()` to add `ai_prompt_log: { create: vi.fn().mockResolvedValue({}) }` alongside `reportTemplate`. Also ensure `logger` is present on ctx (the logPrompt `.catch` uses `ctx.logger.warn`). Adjust the existing `ctx()` minimally.

- [ ] **Step 2: Correr y ver que falla**

`$env:TEMP='D:\Temp'; $env:TMP='D:\Temp'; pnpm --filter @ga10/web test src/server/services/report-import.service.test.ts`
Expected: FAIL — `refineSpec` no existe.

- [ ] **Step 3: Implementar `refineSpec`**

In `apps/web/src/server/services/report-import.service.ts`, add imports:

```ts
import { llm } from '@/server/ai/client';
import { BadRequestError } from '@/server/http/errors';
import { SPEC_REFINE_SYSTEM, buildRefineUser } from '@/server/ai/prompts/report-spec-refine';
```

(If `BadRequestError` / `recognizedSpecSchema` / `normalizeBlockIds` are already imported in this file, reuse them — do not duplicate.)

Add a §19 logger + the function:

```ts
const REFINE_FEATURE = 'reports:refine-spec';

function logRefine(
  ctx: RequestContext,
  entry: { model: string; inputTokens: number; outputTokens: number; durationMs: number; status: 'ok' | 'error' },
): void {
  ctx.prisma.ai_prompt_log
    .create({
      data: {
        userId: ctx.user?.id,
        officeId: ctx.user?.officeIds?.[0],
        feature: REFINE_FEATURE,
        surface: 'web',
        model: entry.model,
        inputTokens: entry.inputTokens,
        outputTokens: entry.outputTokens,
        durationMs: entry.durationMs,
        status: entry.status,
      },
    })
    .catch((err: unknown) => ctx.logger.warn({ err }, 'reports: refine-spec prompt log write failed'));
}

/** Refine an (already user-edited) RecognizedSpec via the text LLM. §19-compliant:
 *  provider-policy `llm()`, ai_prompt_log spend, and Zod validation of the output. */
export async function refineSpec(ctx: RequestContext, spec: RecognizedSpec, instruction: string): Promise<RecognizedSpec> {
  const startedAt = Date.now();
  const res = await llm().complete({
    system: SPEC_REFINE_SYSTEM,
    user: buildRefineUser(spec, instruction),
    json: true,
    maxTokens: 4096,
  });

  logRefine(ctx, {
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
    throw new BadRequestError('refine_invalid_json');
  }
  const result = recognizedSpecSchema.safeParse(parsed);
  if (!result.success) {
    throw new BadRequestError('refine_invalid_shape', result.error.flatten());
  }
  return normalizeBlockIds(result.data);
}
```

- [ ] **Step 4: Correr y ver que pasa**

`$env:TEMP='D:\Temp'; $env:TMP='D:\Temp'; pnpm --filter @ga10/web test src/server/services/report-import.service.test.ts`
Expected: PASS (existing + 2 new).

- [ ] **Step 5: Typecheck + commit**

```bash
$env:TEMP='D:\Temp'; $env:TMP='D:\Temp'; pnpm --filter @ga10/web exec tsc --noEmit
git commit -am "feat(reports): refineSpec service (LLM spec refinement, §19 + Zod)"
```

---

## Task 3: Ruta `refine`

**Files:**
- Create: `apps/web/src/app/api/reports/ai/import-document/refine/route.ts`
- Create: `apps/web/src/app/api/reports/ai/import-document/refine/route.test.ts`

- [ ] **Step 1: Escribir el test que falla**

Create `apps/web/src/app/api/reports/ai/import-document/refine/route.test.ts`:

```ts
import { describe, expect, it, vi, beforeEach } from 'vitest';

vi.mock('@/server/services/report-import.service', () => ({ refineSpec: vi.fn() }));

import * as svc from '@/server/services/report-import.service';
import { handleRefine } from './route';

const spec = { pages: [{ size: 'A4', orientation: 'portrait', blocks: [
  { id: 'b1', type: 'text', bbox: { x: 0.1, y: 0.05, w: 0.8, h: 0.06 }, role: 'header', text: 'X', confidence: 1 },
] }], palette: { primary: '#000', secondary: '#666', background: '#fff' }, fontFamily: 'sans-serif', detectedVariables: [] };

function req(body: unknown) { return new Request('http://localhost/x', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }); }
const ctx = { user: { id: 'u1' } } as never;

describe('POST refine', () => {
  beforeEach(() => vi.mocked(svc.refineSpec).mockReset());

  it('refines and returns the new spec', async () => {
    vi.mocked(svc.refineSpec).mockResolvedValue({ ...spec, fontFamily: 'modern' } as never);
    const res = await handleRefine({ req: req({ spec, instruction: 'Modernize' }), ctx });
    expect(res.status).toBe(200);
    expect((await res.json()).spec.fontFamily).toBe('modern');
    expect(svc.refineSpec).toHaveBeenCalledWith(expect.anything(), expect.anything(), 'Modernize');
  });

  it('400 on invalid body (missing instruction)', async () => {
    const res = await handleRefine({ req: req({ spec }), ctx });
    expect(res.status).toBe(400);
  });

  it('400 on invalid spec', async () => {
    const res = await handleRefine({ req: req({ spec: { pages: [] }, instruction: 'x' }), ctx });
    expect(res.status).toBe(400);
  });
});
```

- [ ] **Step 2: Correr y ver que falla**

`$env:TEMP='D:\Temp'; $env:TMP='D:\Temp'; pnpm --filter @ga10/web test src/app/api/reports/ai/import-document/refine/route.test.ts`
Expected: FAIL — module not found.

- [ ] **Step 3: Implementar la ruta**

Create `apps/web/src/app/api/reports/ai/import-document/refine/route.ts` (mirror the sibling `import-document/route.ts` signature approach — `req: NextRequest | Request`, return `Promise<NextResponse>`, `withAuth(..., { csrf:true, roles:[] })`, rate-limit):

```ts
import { z } from 'zod';
import type { NextRequest } from 'next/server';
import { recognizedSpecSchema } from '@ga10/shared';
import { withAuth } from '@/server/http/with-auth';
import { json, error } from '@/server/http/response';
import { consumeRateLimit } from '@/server/http/rate-limit';
import { redis } from '@/server/redis';
import { HttpError } from '@/server/http/errors';
import type { RequestContext } from '@/server/http/context';
import { refineSpec } from '@/server/services/report-import.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const bodySchema = z.object({
  spec: recognizedSpecSchema,
  instruction: z.string().min(1).max(2000),
}).strict();

export async function handleRefine({ req, ctx }: { req: NextRequest | Request; ctx: RequestContext }): Promise<Response> {
  const parsed = bodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return error(400, 'invalid_body', parsed.error.flatten());
  try {
    const spec = await refineSpec(ctx, parsed.data.spec, parsed.data.instruction);
    return json({ spec });
  } catch (err) {
    if (err instanceof HttpError) {
      return error(err.status, err.code, process.env.NODE_ENV !== 'production' ? err.details : undefined);
    }
    const msg = err instanceof Error ? err.message : 'refine_failed';
    return error(502, 'refine_failed', process.env.NODE_ENV !== 'production' ? msg : undefined);
  }
}

export const POST = withAuth(async ({ req, ctx, claims }) => {
  await consumeRateLimit(redis, { name: 'reports:ai:import', points: 10, duration: 3600 }, claims.sub);
  return handleRefine({ req, ctx });
}, { csrf: true, roles: [] });
```

IMPORTANT: confirm the exact `withAuth`/`json`/`error`/`RequestContext` import specifiers and the handler signature against `apps/web/src/app/api/reports/ai/import-document/route.ts` (mirror whatever it uses, including the `NextResponse` return type if that's what compiles).

- [ ] **Step 4: Correr y ver que pasa**

`$env:TEMP='D:\Temp'; $env:TMP='D:\Temp'; pnpm --filter @ga10/web test src/app/api/reports/ai/import-document/refine/route.test.ts`
Expected: PASS (3 tests).

- [ ] **Step 5: Typecheck + commit**

```bash
$env:TEMP='D:\Temp'; $env:TMP='D:\Temp'; pnpm --filter @ga10/web exec tsc --noEmit
git add apps/web/src/app/api/reports/ai/import-document/refine
git commit -m "feat(reports): import-document/refine route (LLM spec refinement)"
```

---

## Task 4: Hook `refine()` + estado `refining`

**Files:**
- Modify: `apps/web/src/components/reports/designer/copilot/useDocumentImport.ts`
- Modify: `apps/web/src/components/reports/designer/copilot/useDocumentImport.test.ts`

- [ ] **Step 1: Escribir el test que falla**

Add to `useDocumentImport.test.ts` (it already has the jsdom env + renderHook + a SPEC fixture + the useWebSocket mock):

```ts
  it('refine posts the spec + instruction and replaces the spec on success', async () => {
    const refined = { ...SPEC, fontFamily: 'modern' };
    vi.stubGlobal('fetch', vi.fn()
      .mockResolvedValueOnce({ ok: true, json: async () => ({ spec: SPEC }) })       // analyze (image sync)
      .mockResolvedValueOnce({ ok: true, json: async () => ({ spec: refined }) }),   // refine
    );
    const { result } = renderHook(() => useDocumentImport());
    const png = new File([new Uint8Array([1])], 'r.png', { type: 'image/png' });
    await act(async () => { await result.current.analyze(png); });
    await waitFor(() => expect(result.current.status).toBe('review'));
    await act(async () => { await result.current.refine('Modernize the design'); });
    await waitFor(() => expect(result.current.status).toBe('review'));
    expect(result.current.spec?.fontFamily).toBe('modern');
  });
```

- [ ] **Step 2: Correr y ver que falla**

`$env:TEMP='D:\Temp'; $env:TMP='D:\Temp'; pnpm --filter @ga10/web test src/components/reports/designer/copilot/useDocumentImport.test.ts`
Expected: FAIL — `refine` no existe.

- [ ] **Step 3: Implementar `refine`**

In `apps/web/src/components/reports/designer/copilot/useDocumentImport.ts`:

(a) Add `'refining'` to the `ImportStatus` union.

(b) Add `refine: (instruction: string) => Promise<void>` to the `UseDocumentImport` interface.

(c) Implement it (uses the SAME `getCsrfToken` already imported for the F2b CSRF fix):

```ts
  const refine = useCallback(async (instruction: string) => {
    if (!spec) return;
    setStatus('refining');
    setErrorCode(null);
    try {
      const csrf = getCsrfToken();
      const res = await fetch('/api/reports/ai/import-document/refine', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json', ...(csrf ? { 'x-csrf-token': csrf } : {}) },
        body: JSON.stringify({ spec, instruction }),
      });
      if (!res.ok) {
        const b = (await res.json().catch(() => ({}))) as { error?: { code?: string } };
        throw new Error(b.error?.code ?? `error_${res.status}`);
      }
      const data = (await res.json()) as { spec: RecognizedSpec };
      setSpec(data.spec);
      setStatus('review');
    } catch (err) {
      setErrorCode(err instanceof Error ? err.message : 'error');
      setStatus('error');
    }
  }, [spec]);
```

(d) Add `refine` to the returned object.

(Confirm `getCsrfToken` is already imported from `@/lib/api/client` — it was added in the F2b CSRF fix. If not present, add the import.)

- [ ] **Step 4: Correr y ver que pasa**

`$env:TEMP='D:\Temp'; $env:TMP='D:\Temp'; pnpm --filter @ga10/web test src/components/reports/designer/copilot/useDocumentImport.test.ts`
Expected: PASS (existing + new refine test).

- [ ] **Step 5: Typecheck + commit**

```bash
$env:TEMP='D:\Temp'; $env:TMP='D:\Temp'; pnpm --filter @ga10/web exec tsc --noEmit
git commit -am "feat(reports): useDocumentImport.refine (LLM refinement) + refining status"
```

---

## Task 5: UI de refine en el panel

> **DEPENDENCIA:** ejecutar **Task 6 (i18n)** ANTES que esta tarea — el test del panel
> referencia las claves `reports.docImport.refinePreset*` / `refinePlaceholder` /
> `refineRun`, que las añade Task 6. (En ejecución subagent-driven, correr T6 antes que T5.)

**Files:**
- Modify: `apps/web/src/components/reports/designer/copilot/DocumentImportReviewPanel.tsx`
- Modify: `apps/web/src/components/reports/designer/copilot/DocumentImportReviewPanel.test.tsx`
- Modify: `apps/web/src/components/reports/designer/copilot/CopilotCommandBox.tsx`

- [ ] **Step 1: Añadir el test que falla**

Add to `DocumentImportReviewPanel.test.tsx` (it already renders with NextIntlClientProvider + enMessages):

```ts
  it('calls onRefine with a preset instruction when a preset chip is clicked', () => {
    const onRefine = vi.fn();
    renderPanel(<DocumentImportReviewPanel spec={spec} onDeleteBlock={vi.fn()} onSetBlockType={vi.fn()} onGenerate={vi.fn()} onCancel={vi.fn()} onRefine={onRefine} refining={false} busy={false} />);
    fireEvent.click(screen.getByText(enMessages.reports.docImport.refinePresetModernize));
    expect(onRefine).toHaveBeenCalledWith(expect.stringContaining('Modernize'));
  });

  it('calls onRefine with the typed free-text instruction', () => {
    const onRefine = vi.fn();
    renderPanel(<DocumentImportReviewPanel spec={spec} onDeleteBlock={vi.fn()} onSetBlockType={vi.fn()} onGenerate={vi.fn()} onCancel={vi.fn()} onRefine={onRefine} refining={false} busy={false} />);
    const input = screen.getByPlaceholderText(enMessages.reports.docImport.refinePlaceholder);
    fireEvent.change(input, { target: { value: 'make the title bigger' } });
    fireEvent.click(screen.getByText(enMessages.reports.docImport.refineRun));
    expect(onRefine).toHaveBeenCalledWith('make the title bigger');
  });
```

(The existing panel tests must keep passing — they call the panel WITHOUT `onRefine`/`refining`; make those props OPTIONAL so old usages compile, OR update the existing test renders to pass them. Prefer making `onRefine?`/`refining?` optional and rendering the refine UI only when `onRefine` is provided.)

- [ ] **Step 2: Correr y ver que falla**

`$env:TEMP='D:\Temp'; $env:TMP='D:\Temp'; pnpm --filter @ga10/web test src/components/reports/designer/copilot/DocumentImportReviewPanel.test.tsx`
Expected: FAIL — refine UI not present.

- [ ] **Step 3: Implementar la UI de refine**

In `apps/web/src/components/reports/designer/copilot/DocumentImportReviewPanel.tsx`:

(a) Extend the Props:
```ts
interface Props {
  spec: RecognizedSpec;
  busy: boolean;
  onDeleteBlock: (id: string) => void;
  onSetBlockType: (id: string, type: RecognizedBlockType) => void;
  onGenerate: (mode: ApplyMode) => void;
  onCancel: () => void;
  onRefine?: (instruction: string) => void;
  refining?: boolean;
}
```

(b) Add the preset constants (English instructions; chip labels come from i18n) near the top of the file:
```ts
const REFINE_PRESETS: Array<{ key: string; instruction: string }> = [
  { key: 'Modernize', instruction: 'Modernize the design: clean spacing, a refined palette, and a modern sans-serif font.' },
  { key: 'OptimizeSpace', instruction: 'Optimize the use of space: reduce gaps, align blocks, and balance the layout.' },
  { key: 'Reorganize', instruction: 'Reorganize the layout into a clear top-to-bottom reading order with logical grouping.' },
  { key: 'Readability', instruction: 'Improve readability: larger headings, consistent alignment, and a clearer visual hierarchy.' },
  { key: 'Corporate', instruction: 'Apply a clean, professional corporate style: a restrained palette, consistent typography, and aligned blocks.' },
];
```

(c) Inside the component, add free-text state and render the refine section (only when `onRefine` is provided), placed between the block table and the generate row:
```tsx
  const [refineText, setRefineText] = useState('');
  // ...
  {onRefine && (
    <div style={{ marginTop: 10, paddingTop: 10, borderTop: '1px solid var(--color-border)' }}>
      <div style={{ fontSize: 11, color: 'var(--color-text-secondary)', marginBottom: 6 }}>{t('refineTitle')}</div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 6 }}>
        {REFINE_PRESETS.map((p) => (
          <Button key={p.key} size="small" outlined disabled={busy || refining} label={t(`refinePreset${p.key}`)} onClick={() => onRefine(p.instruction)} />
        ))}
      </div>
      <div style={{ display: 'flex', gap: 6 }}>
        <input
          type="text"
          value={refineText}
          onChange={(e) => setRefineText(e.target.value)}
          placeholder={t('refinePlaceholder')}
          disabled={busy || refining}
          style={{ flex: 1, height: 28, fontSize: 12, padding: '0 8px', border: '1px solid var(--color-border)', borderRadius: 6, background: 'var(--color-bg)' }}
        />
        <Button
          size="small"
          icon={refining ? 'pi pi-spin pi-spinner' : 'pi pi-sparkles'}
          label={t('refineRun')}
          disabled={busy || refining || !refineText.trim()}
          onClick={() => onRefine(refineText.trim())}
        />
      </div>
    </div>
  )}
```

(Add `useState` to the React import if not already imported; the panel already imports `useState` for the mode toggle.)

(d) In `apps/web/src/components/reports/designer/copilot/CopilotCommandBox.tsx`, where `<DocumentImportReviewPanel ... />` is rendered, add the new props:
```tsx
  onRefine={(instruction) => void di.refine(instruction)}
  refining={di.status === 'refining'}
```
Also include `'refining'` in the panel's `busy` consideration if needed — the panel already receives `busy={di.status === 'generating'}`; keep that, and the refine controls gate on `refining` separately.

- [ ] **Step 4: Correr y ver que pasa**

`$env:TEMP='D:\Temp'; $env:TMP='D:\Temp'; pnpm --filter @ga10/web test src/components/reports/designer/copilot`
Expected: PASS (existing panel + box tests + 2 new refine tests).

- [ ] **Step 5: Typecheck + commit**

```bash
$env:TEMP='D:\Temp'; $env:TMP='D:\Temp'; pnpm --filter @ga10/web exec tsc --noEmit
git commit -am "feat(reports): Refine-with-AI UI (presets + free text) in the review panel"
```

---

## Task 6: i18n

**Files:**
- Modify: `apps/web/messages/en.json`

- [ ] **Step 1: Añadir las claves**

In `apps/web/messages/en.json`, add to the `reports.docImport` namespace:
```json
"refineTitle": "Refine with AI",
"refinePresetModernize": "Modernize",
"refinePresetOptimizeSpace": "Optimize space",
"refinePresetReorganize": "Reorganize",
"refinePresetReadability": "Readability",
"refinePresetCorporate": "Corporate style",
"refinePlaceholder": "Describe a change… (e.g. make the title bigger)",
"refineRun": "Refine",
```

- [ ] **Step 2: Propagar + commit**

```bash
$env:TEMP='D:\Temp'; $env:TMP='D:\Temp'; pnpm --filter @ga10/web i18n:sync
git add apps/web/messages
git commit -m "i18n(reports): refine-with-AI panel strings"
```

(If `i18n:sync` isn't the script name, use the `add-translation-key` skill to propagate to all 7 locales.)

---

## Task 7: Gate de verificación + docs

**Files:**
- Modify: `docs/superpowers/specs/2026-06-03-reports-document-import-to-template-design.md`

- [ ] **Step 1: Workspace typecheck**

`$env:TEMP='D:\Temp'; $env:TMP='D:\Temp'; pnpm -w typecheck` — apps/web + apps/worker 0 errors. Record any unrelated pre-existing issues verbatim; fix any in F4 files.

- [ ] **Step 2: Lint**

`$env:TEMP='D:\Temp'; $env:TMP='D:\Temp'; pnpm --filter @ga10/web lint` — 0 errors in F4 files (warnings ok).

- [ ] **Step 3: Run the import + F4 suite**

```
$env:TEMP='D:\Temp'; $env:TMP='D:\Temp'; pnpm --filter @ga10/web test src/server/services/report-import.service.test.ts src/app/api/reports/ai/import-document src/components/reports/designer/copilot
```
Expected: all green.

- [ ] **Step 4: Marcar F4 en el spec**

In `docs/superpowers/specs/2026-06-03-reports-document-import-to-template-design.md`, prefix the `- **F4 — Refinar con IA` bullet with `✅ ` + append ` (implementado — ver docs/superpowers/plans/2026-06-03-reports-document-import-f4-refine.md)`.

- [ ] **Step 5: Commit**

```bash
git add docs/superpowers/specs/2026-06-03-reports-document-import-to-template-design.md
git commit -m "docs(reports): mark F4 (refine with AI) complete"
```

---

## Notas de riesgo

- **Tokens:** el refine manda el spec JSON completo + la instrucción. Para specs grandes (muchas páginas/bloques) crece; el `maxTokens: 4096` acota la salida. Aceptable para el caso típico (1 página).
- **Determinismo:** el LLM puede devolver un spec con cambios inesperados; el usuario revisa el resultado en el panel y puede deshacer (re-analizar) o seguir editando. La validación Zod + `normalizeBlockIds` garantizan un spec bien formado y con ids únicos.
- **Preset instructions** viven en el cliente (UX); el endpoint toma instrucción libre. Cambiar/añadir presets no toca el servidor.
- **§19:** el refine corre en web vía `llm()` (provider-policy) y loguea a `ai_prompt_log` (feature `reports:refine-spec`).
