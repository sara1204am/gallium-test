# Importar documento → plantilla editable (F3: review panel rico) — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Enriquecer el panel de revisión del import: mostrar el documento original con overlays de bounding box (coloreados por confianza, sincronizados con la lista), editar bbox por **drag/resize** sobre el overlay, editar el binding por bloque, y ajustar paleta/`fontFamily` antes de generar.

**Architecture:** Cambio base — los endpoints de reconocimiento devuelven `{ spec, previewImage }` (base64 PNG: la imagen subida; o el PNG de `rasterizePdfFirstPage` que hoy se descarta). El hook guarda `previewImage` + métodos `setBlockBbox`/`setBlockBinding`. Un componente nuevo `DocumentPreviewOverlay` renderiza `<img>` + cajas absolutas con handles de resize (matemática adaptada de `CanvasElementHost`, a coordenadas normalizadas 0..1). Reusa el mapper/generate/schema sin cambios.

**Tech Stack:** React 19 + TypeScript, PrimeReact, next-intl, Vitest + RTL. Sin nuevas deps (el overlay usa eventos de mouse planos + SVG/divs absolutos, NO dnd-kit).

**Alcance:** SOLO el panel rico. Reusa todo el pipeline F1/F2/F4. NO toca mapper/generate/schema/recognición (más allá de añadir `previewImage` al retorno).

---

## Contratos verificados (anclas)

- Service `apps/web/src/server/services/report-import.service.ts`: `recognizeImageToSpec(ctx, base64, mime)` (hoy → `RecognizedSpec` vía `recognizeTemplate` + `normalizeBlockIds`) y `recognizePdfToSpec(ctx, buffer)` (hoy → `RecognizedSpec` vía `rasterizePdfFirstPage` + `recognizeImageToSpec`). `rasterizePdfFirstPage(buffer) → { pageCount, firstPagePng: Buffer }`.
- Rutas: `import-document/route.ts` (image→recognizeImageToSpec, pdf→recognizePdfToSpec, devuelve `{ spec }`); `recognize-converted/route.ts` (recognizePdfToSpec, devuelve `{ spec }`).
- Hook `useDocumentImport.ts`: estado `status`/`spec`/`errorCode`, métodos `deleteBlock`/`setBlockType` (patrón inmutable `setSpec(s => ...)`), `analyze` (lee `{ spec? }` o `{ async,... }`), `recognizeConverted` (lee `{ spec }`).
- `RecognizedBlock` (de `@ga10/shared`): `{ id, type, bbox:{x,y,w,h 0..1}, role, text?, binding?, confidence, style? }`. `RecognizedBbox = { x,y,w,h }`.
- Resize math fuente: `apps/web/src/components/reports/designer/canvas/CanvasElementHost.tsx` — `HANDLE_POSITIONS` (8 handles nw/n/ne/e/se/s/sw/w) + `handleResizeMouseDown` (delta → ajusta nw/nh/nx/ny según qué bordes incluye el handle; min-size; commit en mouseup).
- Panel `DocumentImportReviewPanel.tsx`: lista de bloques (type select, text, confidence, delete), refine UI (F4), mode toggle, generate. i18n `reports.docImport`.

---

## File Structure

**Crear:**
- `apps/web/src/components/reports/designer/copilot/DocumentPreviewOverlay.tsx` — img + bbox overlay con drag/resize.
- `apps/web/src/components/reports/designer/copilot/DocumentPreviewOverlay.test.tsx`.

**Modificar:**
- `apps/web/src/server/services/report-import.service.ts` — `recognizeImageToSpec`/`recognizePdfToSpec` devuelven `{ spec, previewImage }` (+test).
- `apps/web/src/app/api/reports/ai/import-document/route.ts` — devolver `{ spec, previewImage }` (+test).
- `apps/web/src/app/api/reports/ai/import-document/recognize-converted/route.ts` — devolver `{ spec, previewImage }` (+test).
- `apps/web/src/components/reports/designer/copilot/useDocumentImport.ts` — `previewImage`, `setBlockBbox`, `setBlockBinding` (+test).
- `apps/web/src/components/reports/designer/copilot/DocumentImportReviewPanel.tsx` — montar overlay + binding inputs + palette + selección (+test).
- `apps/web/src/components/reports/designer/copilot/CopilotCommandBox.tsx` — pasar `previewImage`/`onSetBlockBbox`/`onSetBlockBinding`.
- `apps/web/messages/en.json` — claves F3.

---

## Task 1: Threading de `previewImage` (service + rutas)

**Files:**
- Modify: `apps/web/src/server/services/report-import.service.ts`
- Modify: `apps/web/src/server/services/report-import.service.test.ts`
- Modify: `apps/web/src/app/api/reports/ai/import-document/route.ts` (+ `.test.ts`)
- Modify: `apps/web/src/app/api/reports/ai/import-document/recognize-converted/route.ts` (+ `.test.ts`)

- [ ] **Step 1: Actualizar los tests (fallan)**

(a) In `report-import.service.test.ts`, the existing `recognizeImageToSpec` and `recognizePdfToSpec` tests assert a bare `RecognizedSpec`. Update them to the wrapped shape:
- `recognizeImageToSpec`: `const out = await recognizeImageToSpec(ctx(), 'AAAA', 'image/png'); expect(out.spec.pages...).toBe(...); expect(out.previewImage).toBe('AAAA');` (previewImage = the input base64).
- `recognizePdfToSpec` (it mocks `rasterizePdfFirstPage` → `{ firstPagePng: Buffer.from([0x89,0x50,0x4e,0x47]) }` and `recognizeTemplate`): `const out = await recognizePdfToSpec(ctx(), Buffer.from('pdf')); expect(out.spec.pages[0]!.blocks[0]!.id).toBe('p1b1'); expect(typeof out.previewImage).toBe('string');` (previewImage = the png base64).

(b) In `import-document/route.test.ts`, the image + pdf tests mock `recognizeImageToSpec`/`recognizePdfToSpec`. Update those mocks to resolve `{ spec, previewImage: 'PV' }` and assert `body.previewImage` is present. E.g. for the PNG test: `vi.mocked(svc.recognizeImageToSpec).mockResolvedValue({ spec, previewImage: 'PV' }); ... expect((await res.json())).toMatchObject({ spec: {...}, previewImage: 'PV' });`. Same for the PDF test (`recognizePdfToSpec` → `{ spec, previewImage: 'PV' }`).

(c) In `recognize-converted/route.test.ts`, the happy test mocks `recognizePdfToSpec`. Update it to resolve `{ spec, previewImage: 'PV' }` and assert the response is `{ spec, previewImage: 'PV' }`.

- [ ] **Step 2: Correr y ver que fallan**

`$env:TEMP='D:\Temp'; $env:TMP='D:\Temp'; pnpm --filter @ga10/web test src/server/services/report-import.service.test.ts src/app/api/reports/ai/import-document`
Expected: FAIL (return shapes don't match yet).

- [ ] **Step 3: Implementar el cambio de retorno**

In `report-import.service.ts`, change the two functions to return `{ spec, previewImage }`:

```ts
export async function recognizeImageToSpec(
  ctx: RequestContext,
  imageBase64: string,
  mimeType: string,
): Promise<{ spec: RecognizedSpec; previewImage: string }> {
  const spec = await recognizeTemplate(ctx, imageBase64, mimeType);
  return { spec: normalizeBlockIds(spec), previewImage: imageBase64 };
}

export async function recognizePdfToSpec(ctx: RequestContext, buffer: Buffer): Promise<{ spec: RecognizedSpec; previewImage: string }> {
  const { firstPagePng } = await rasterizePdfFirstPage(buffer);
  // recognizeImageToSpec already returns { spec, previewImage: <the png base64> }.
  return recognizeImageToSpec(ctx, firstPagePng.toString('base64'), 'image/png');
}
```

(If `recognizeImageToSpec` previously returned `normalizeBlockIds(spec)` directly, the new version wraps it — keep the `normalizeBlockIds` call inside `spec`.)

In `import-document/route.ts`, update the dispatch + responses:
```ts
    const { spec, previewImage } =
      ft.mime === PDF_MIME
        ? await recognizePdfToSpec(ctx as RequestContext, buffer)
        : await recognizeImageToSpec(ctx as RequestContext, buffer.toString('base64'), ft.mime);
    return json({ spec, previewImage });
```
(The DOCX async branch is unchanged — it returns `{ async, importId, jobId }`, no previewImage yet.)

In `recognize-converted/route.ts`, update:
```ts
    const { spec, previewImage } = await recognizePdfToSpec(ctx, pdf);
    await ctx.prisma.reportDocumentImport.update({ where: { id: row.id }, data: { status: 'recognized', specJson: spec as unknown as ..., updatedAt: Date.now() / 1000 } });
    await storage.delete(row.sourceKey).catch(() => undefined);
    await storage.delete(row.pdfKey).catch(() => undefined);
    return json({ spec, previewImage });
```
(Keep the existing specJson cast + cleanup.)

- [ ] **Step 4: Correr y ver que pasan**

`$env:TEMP='D:\Temp'; $env:TMP='D:\Temp'; pnpm --filter @ga10/web test src/server/services/report-import.service.test.ts src/app/api/reports/ai/import-document`
Expected: PASS.

- [ ] **Step 5: Typecheck + commit**

```bash
$env:TEMP='D:\Temp'; $env:TMP='D:\Temp'; pnpm --filter @ga10/web exec tsc --noEmit
git commit -am "feat(reports): return previewImage (base64) from recognize endpoints (F3)"
```

---

## Task 2: Hook — `previewImage` + `setBlockBbox` + `setBlockBinding`

**Files:**
- Modify: `apps/web/src/components/reports/designer/copilot/useDocumentImport.ts`
- Modify: `apps/web/src/components/reports/designer/copilot/useDocumentImport.test.ts`

- [ ] **Step 1: Añadir el test que falla**

Add to `useDocumentImport.test.ts`. First the SPEC fixture / fetch stubs already exist. Update the image-analyze stub to ALSO return previewImage, and add tests:

```ts
  it('stores previewImage from the analyze response and edits bbox/binding', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: async () => ({ spec: SPEC, previewImage: 'PVDATA' }) }));
    const { result } = renderHook(() => useDocumentImport());
    const png = new File([new Uint8Array([1])], 'r.png', { type: 'image/png' });
    await act(async () => { await result.current.analyze(png); });
    await waitFor(() => expect(result.current.status).toBe('review'));
    expect(result.current.previewImage).toBe('PVDATA');

    const id = result.current.spec!.pages[0]!.blocks[0]!.id;
    act(() => result.current.setBlockBbox(id, { x: 0.2, y: 0.3, w: 0.4, h: 0.1 }));
    expect(result.current.spec!.pages[0]!.blocks[0]!.bbox).toEqual({ x: 0.2, y: 0.3, w: 0.4, h: 0.1 });

    act(() => result.current.setBlockBinding(id, 'persona.nombre'));
    expect(result.current.spec!.pages[0]!.blocks[0]!.binding).toBe('persona.nombre');
    act(() => result.current.setBlockBinding(id, ''));
    expect(result.current.spec!.pages[0]!.blocks[0]!.binding).toBeUndefined();
  });
```

- [ ] **Step 2: Correr y ver que falla**

`$env:TEMP='D:\Temp'; $env:TMP='D:\Temp'; pnpm --filter @ga10/web test src/components/reports/designer/copilot/useDocumentImport.test.ts`
Expected: FAIL — `previewImage`/`setBlockBbox`/`setBlockBinding` no existen.

- [ ] **Step 3: Implementar**

In `useDocumentImport.ts`:

(a) Import the bbox type: add `RecognizedBbox` to the existing `@ga10/shared` import (`import type { ..., RecognizedBbox } from '@ga10/shared'`).

(b) Add state + extend the interface:
```ts
  const [previewImage, setPreviewImage] = useState<string | null>(null);
```
Add to the `UseDocumentImport` interface:
```ts
  previewImage: string | null;
  setBlockBbox: (id: string, bbox: RecognizedBbox) => void;
  setBlockBinding: (id: string, binding: string) => void;
```

(c) Set `previewImage` where the spec is set from a `{ spec, previewImage }` response. In `analyze` (the sync `data.spec` branch) and in `recognizeConverted`, read `previewImage`:
```ts
      // analyze sync branch:
      if (data.spec) { setSpec(data.spec); setPreviewImage(data.previewImage ?? null); setStatus('review'); return; }
```
(Update the `analyze` response type to include `previewImage?: string`. In `recognizeConverted`, the response type becomes `{ spec: RecognizedSpec; previewImage?: string }` → `setSpec(data.spec); setPreviewImage(data.previewImage ?? null);`.)
(Refine does NOT change previewImage — leave it.)

(d) Add the two editors (immutable, same pattern as `setBlockType`):
```ts
  const setBlockBbox = useCallback((id: string, bbox: RecognizedBbox) => {
    setSpec((s) => s ? { ...s, pages: s.pages.map((p) => ({ ...p, blocks: p.blocks.map((b) => b.id === id ? { ...b, bbox } : b) })) } : s);
  }, []);

  const setBlockBinding = useCallback((id: string, binding: string) => {
    const trimmed = binding.trim();
    setSpec((s) => s ? { ...s, pages: s.pages.map((p) => ({ ...p, blocks: p.blocks.map((b) => {
      if (b.id !== id) return b;
      if (!trimmed) { const { binding: _drop, ...rest } = b; return rest; }
      return { ...b, binding: trimmed };
    }) })) } : s);
  }, []);
```
(Empty binding REMOVES the field — `recognizedSpecSchema` has `binding?` optional/strict, so an empty string would be invalid-ish; dropping it is correct.)

(e) `reset()` should also `setPreviewImage(null)`.

(f) Add `previewImage`, `setBlockBbox`, `setBlockBinding` to the returned object.

- [ ] **Step 4: Correr y ver que pasa**

`$env:TEMP='D:\Temp'; $env:TMP='D:\Temp'; pnpm --filter @ga10/web test src/components/reports/designer/copilot/useDocumentImport.test.ts`
Expected: PASS (existing + new).

- [ ] **Step 5: Typecheck + commit**

```bash
$env:TEMP='D:\Temp'; $env:TMP='D:\Temp'; pnpm --filter @ga10/web exec tsc --noEmit
git commit -am "feat(reports): useDocumentImport previewImage + setBlockBbox + setBlockBinding"
```

---

## Task 3: `DocumentPreviewOverlay` (img + bbox + drag/resize) — TAREA DE RIESGO

> **Nota para el implementer:** este componente hace drag/resize sobre coordenadas
> NORMALIZADAS (0..1) usando el tamaño en px del contenedor (`getBoundingClientRect`).
> En jsdom `getBoundingClientRect` devuelve 0 por defecto — el test lo mockea a un tamaño
> fijo. Adapta la matemática de `CanvasElementHost.handleResizeMouseDown` (lee ese archivo)
> a unidades normalizadas. Si el drag/resize se te complica, prioriza: (1) render de cajas
> por bloque + selección al click; (2) resize por handles; (3) drag del cuerpo. Reporta qué
> lograste.

**Files:**
- Create: `apps/web/src/components/reports/designer/copilot/DocumentPreviewOverlay.tsx`
- Create: `apps/web/src/components/reports/designer/copilot/DocumentPreviewOverlay.test.tsx`

- [ ] **Step 1: Escribir el test que falla**

Create `apps/web/src/components/reports/designer/copilot/DocumentPreviewOverlay.test.tsx`:

```tsx
// @vitest-environment jsdom
import { describe, expect, it, vi, afterEach } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { RecognizedBlock } from '@ga10/shared';
import { DocumentPreviewOverlay } from './DocumentPreviewOverlay';

afterEach(() => cleanup());

const blocks: RecognizedBlock[] = [
  { id: 'b1', type: 'text', bbox: { x: 0.1, y: 0.1, w: 0.4, h: 0.1 }, role: 'header', text: 'T', confidence: 0.9 },
  { id: 'b2', type: 'image', bbox: { x: 0.1, y: 0.4, w: 0.2, h: 0.1 }, role: 'body', confidence: 0.4 },
];

// jsdom returns 0 for layout; mock the container box so the overlay can map px<->normalized.
function mockRect(el: Element, w = 1000, h = 800) {
  vi.spyOn(el, 'getBoundingClientRect').mockReturnValue({ x: 0, y: 0, top: 0, left: 0, right: w, bottom: h, width: w, height: h, toJSON: () => ({}) } as DOMRect);
}

describe('DocumentPreviewOverlay', () => {
  it('renders the preview image and one box per block', () => {
    render(<DocumentPreviewOverlay previewImage="UFY=" blocks={blocks} selectedId={null} onSelect={vi.fn()} onSetBbox={vi.fn()} />);
    const img = screen.getByRole('img');
    expect(img).toHaveAttribute('src', expect.stringContaining('UFY='));
    expect(screen.getAllByTestId('bbox')).toHaveLength(2);
  });

  it('calls onSelect with the block id when a box is clicked', () => {
    const onSelect = vi.fn();
    render(<DocumentPreviewOverlay previewImage="x" blocks={blocks} selectedId={null} onSelect={onSelect} onSetBbox={vi.fn()} />);
    fireEvent.mouseDown(screen.getAllByTestId('bbox')[0]!);
    expect(onSelect).toHaveBeenCalledWith('b1');
  });

  it('resizes via the SE handle and commits a normalized bbox on mouseup', () => {
    const onSetBbox = vi.fn();
    const { container } = render(<DocumentPreviewOverlay previewImage="x" blocks={blocks} selectedId="b1" onSelect={vi.fn()} onSetBbox={onSetBbox} />);
    const root = container.querySelector('[data-testid="overlay-root"]')!;
    mockRect(root);
    const seHandle = screen.getByTestId('handle-se-b1');
    fireEvent.mouseDown(seHandle, { clientX: 500, clientY: 240 }); // box b1 SE corner ~ (0.5*1000, 0.2*800)
    fireEvent.mouseMove(window, { clientX: 600, clientY: 320 });   // +100px x (+0.1 w), +80px y (+0.1 h)
    fireEvent.mouseUp(window);
    expect(onSetBbox).toHaveBeenCalledWith('b1', expect.objectContaining({
      x: 0.1, y: 0.1,
      w: expect.closeTo(0.5, 2),
      h: expect.closeTo(0.2, 2),
    }));
  });
});
```

(If `expect.closeTo` isn't available in the installed vitest, assert with a manual tolerance, e.g. `expect(Math.abs(arg.w - 0.5) < 0.02).toBe(true)`.)

- [ ] **Step 2: Correr y ver que falla**

`$env:TEMP='D:\Temp'; $env:TMP='D:\Temp'; pnpm --filter @ga10/web test src/components/reports/designer/copilot/DocumentPreviewOverlay.test.tsx`
Expected: FAIL — module not found.

- [ ] **Step 3: Implementar el overlay**

READ `apps/web/src/components/reports/designer/canvas/CanvasElementHost.tsx` (lines 11–20 `HANDLE_POSITIONS`, 82–140 `handleResizeMouseDown`) and adapt the math to normalized 0..1 units. Create `apps/web/src/components/reports/designer/copilot/DocumentPreviewOverlay.tsx`:

```tsx
'use client';
import { useCallback, useRef, useState } from 'react';
import type { RecognizedBlock, RecognizedBbox } from '@ga10/shared';

const HANDLES = [
  { id: 'nw', cursor: 'nw-resize', sx: 0, sy: 0 },
  { id: 'n',  cursor: 'n-resize',  sx: 0.5, sy: 0 },
  { id: 'ne', cursor: 'ne-resize', sx: 1, sy: 0 },
  { id: 'e',  cursor: 'e-resize',  sx: 1, sy: 0.5 },
  { id: 'se', cursor: 'se-resize', sx: 1, sy: 1 },
  { id: 's',  cursor: 's-resize',  sx: 0.5, sy: 1 },
  { id: 'sw', cursor: 'sw-resize', sx: 0, sy: 1 },
  { id: 'w',  cursor: 'w-resize',  sx: 0, sy: 0.5 },
] as const;

const MIN = 0.02; // min normalized size

interface Props {
  previewImage: string;          // base64 PNG (no data: prefix)
  blocks: RecognizedBlock[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  onSetBbox: (id: string, bbox: RecognizedBbox) => void;
}

function clamp01(n: number): number {
  return Math.max(0, Math.min(1, n));
}
function confidenceColor(c: number): string {
  if (c < 0.5) return 'var(--color-danger, #ef4444)';
  if (c < 0.8) return 'var(--color-warning, #f59e0b)';
  return 'var(--color-primary, #3b82f6)';
}

export function DocumentPreviewOverlay({ previewImage, blocks, selectedId, onSelect, onSetBbox }: Props) {
  const rootRef = useRef<HTMLDivElement>(null);
  const [live, setLive] = useState<{ id: string; bbox: RecognizedBbox } | null>(null);

  // Pointer-driven drag (whole box) or resize (a handle). `mode` = 'move' | handle id.
  const startInteraction = useCallback(
    (e: React.MouseEvent, block: RecognizedBlock, mode: 'move' | string) => {
      e.preventDefault();
      e.stopPropagation();
      onSelect(block.id);
      const rect = rootRef.current?.getBoundingClientRect();
      const W = rect?.width || 1;
      const H = rect?.height || 1;
      const start = { x: e.clientX, y: e.clientY, ...block.bbox };
      let current: RecognizedBbox = { ...block.bbox };

      function onMove(ev: MouseEvent) {
        const dx = (ev.clientX - start.x) / W;
        const dy = (ev.clientY - start.y) / H;
        let { x, y, w, h } = start;
        if (mode === 'move') {
          x = clamp01(start.x === undefined ? 0 : start.x + dx); // start.x here is the bbox x (see start spread)
        }
        // NOTE: `start` spreads block.bbox (x,y,w,h) AND clientX/clientY — rename to avoid clash; see below.
        current = { x, y, w, h };
        setLive({ id: block.id, bbox: current });
      }
      function onUp() {
        window.removeEventListener('mousemove', onMove);
        window.removeEventListener('mouseup', onUp);
        setLive(null);
        onSetBbox(block.id, current);
      }
      window.addEventListener('mousemove', onMove);
      window.addEventListener('mouseup', onUp);
    },
    [onSelect, onSetBbox],
  );

  return (
    <div ref={rootRef} data-testid="overlay-root" style={{ position: 'relative', width: '100%', userSelect: 'none' }}>
      <img src={`data:image/png;base64,${previewImage}`} alt="document preview" style={{ display: 'block', width: '100%' }} />
      {blocks.map((b) => {
        const bbox = live && live.id === b.id ? live.bbox : b.bbox;
        const selected = b.id === selectedId;
        const color = confidenceColor(b.confidence);
        return (
          <div
            key={b.id}
            data-testid="bbox"
            onMouseDown={(e) => startInteraction(e, b, 'move')}
            style={{
              position: 'absolute',
              left: `${bbox.x * 100}%`, top: `${bbox.y * 100}%`,
              width: `${bbox.w * 100}%`, height: `${bbox.h * 100}%`,
              border: `2px solid ${color}`,
              background: selected ? 'rgba(59,130,246,0.10)' : 'transparent',
              cursor: 'move', boxSizing: 'border-box',
            }}
          >
            {selected && HANDLES.map((hd) => (
              <div
                key={hd.id}
                data-testid={`handle-${hd.id}-${b.id}`}
                onMouseDown={(e) => startInteraction(e, b, hd.id)}
                style={{
                  position: 'absolute', width: 8, height: 8, background: color, borderRadius: 2,
                  left: `calc(${hd.sx * 100}% - 4px)`, top: `calc(${hd.sy * 100}% - 4px)`, cursor: hd.cursor,
                }}
              />
            ))}
          </div>
        );
      })}
    </div>
  );
}
```

> **IMPORTANT (the snippet above has a deliberate naming clash to FIX):** rename the
> `start` object so the bbox fields and the pointer coords don't collide, and implement the
> full move + resize math. Concretely, build it like this inside `startInteraction`:
> ```ts
> const px = { x: e.clientX, y: e.clientY };
> const orig = { ...block.bbox }; // x,y,w,h (normalized)
> function onMove(ev: MouseEvent) {
>   const dx = (ev.clientX - px.x) / W;
>   const dy = (ev.clientY - px.y) / H;
>   let { x, y, w, h } = orig;
>   if (mode === 'move') { x = orig.x + dx; y = orig.y + dy; }
>   else { // resize — mode is a handle id like 'se'
>     if (mode.includes('e')) w = Math.max(MIN, orig.w + dx);
>     if (mode.includes('s')) h = Math.max(MIN, orig.h + dy);
>     if (mode.includes('w')) { w = Math.max(MIN, orig.w - dx); x = orig.x + orig.w - w; }
>     if (mode.includes('n')) { h = Math.max(MIN, orig.h - dy); y = orig.y + orig.h - h; }
>   }
>   x = clamp01(x); y = clamp01(y);
>   w = Math.min(w, 1 - x); h = Math.min(h, 1 - y);
>   current = { x, y, w, h };
>   setLive({ id: block.id, bbox: current });
> }
> ```
> This mirrors `CanvasElementHost.handleResizeMouseDown` (which edges move which corner)
> but in normalized units, with min-size `MIN` and clamping to the page. Replace the
> placeholder `onMove` in the snippet with this.

- [ ] **Step 4: Correr y ver que pasa**

`$env:TEMP='D:\Temp'; $env:TMP='D:\Temp'; pnpm --filter @ga10/web test src/components/reports/designer/copilot/DocumentPreviewOverlay.test.tsx`
Expected: PASS (3 tests). Iterate on the math until the SE-resize test commits `{ x:0.1, y:0.1, w:~0.5, h:~0.2 }`. If `expect.closeTo` is unavailable, switch to a manual tolerance assertion.

- [ ] **Step 5: Typecheck + commit**

```bash
$env:TEMP='D:\Temp'; $env:TMP='D:\Temp'; pnpm --filter @ga10/web exec tsc --noEmit
git add apps/web/src/components/reports/designer/copilot/DocumentPreviewOverlay.tsx apps/web/src/components/reports/designer/copilot/DocumentPreviewOverlay.test.tsx
git commit -m "feat(reports): DocumentPreviewOverlay (bbox overlay with drag/resize)"
```

---

## Task 4: Integrar overlay + binding + paleta en el panel

**Files:**
- Modify: `apps/web/src/components/reports/designer/copilot/DocumentImportReviewPanel.tsx`
- Modify: `apps/web/src/components/reports/designer/copilot/DocumentImportReviewPanel.test.tsx`
- Modify: `apps/web/src/components/reports/designer/copilot/CopilotCommandBox.tsx`

- [ ] **Step 1: Añadir tests que fallan**

Add to `DocumentImportReviewPanel.test.tsx`:

```tsx
  it('renders the preview overlay when previewImage + onSetBlockBbox are provided', () => {
    renderPanel(<DocumentImportReviewPanel spec={spec} onDeleteBlock={vi.fn()} onSetBlockType={vi.fn()} onGenerate={vi.fn()} onCancel={vi.fn()} busy={false} previewImage="UFY=" onSetBlockBbox={vi.fn()} onSetBlockBinding={vi.fn()} />);
    expect(screen.getByRole('img')).toBeInTheDocument();
    expect(screen.getAllByTestId('bbox').length).toBeGreaterThan(0);
  });

  it('calls onSetBlockBinding when a binding field changes', () => {
    const onSetBlockBinding = vi.fn();
    renderPanel(<DocumentImportReviewPanel spec={spec} onDeleteBlock={vi.fn()} onSetBlockType={vi.fn()} onGenerate={vi.fn()} onCancel={vi.fn()} busy={false} previewImage="x" onSetBlockBbox={vi.fn()} onSetBlockBinding={onSetBlockBinding} />);
    const bindingInput = screen.getAllByLabelText(enMessages.reports.docImport.blockBinding)[0]!;
    fireEvent.change(bindingInput, { target: { value: 'persona.nombre' } });
    expect(onSetBlockBinding).toHaveBeenCalledWith('b1', 'persona.nombre');
  });
```

(`spec` in this test file has blocks `b1`/`b2`. Make the new props OPTIONAL so existing tests without them keep passing.)

- [ ] **Step 2: Correr y ver que falla**

`$env:TEMP='D:\Temp'; $env:TMP='D:\Temp'; pnpm --filter @ga10/web test src/components/reports/designer/copilot/DocumentImportReviewPanel.test.tsx`
Expected: FAIL.

- [ ] **Step 3: Implementar**

In `DocumentImportReviewPanel.tsx`:

(a) Import the overlay + extend Props (new props OPTIONAL):
```ts
import { DocumentPreviewOverlay } from './DocumentPreviewOverlay';
// ...
  previewImage?: string | null;
  onSetBlockBbox?: (id: string, bbox: RecognizedBbox) => void;
  onSetBlockBinding?: (id: string, binding: string) => void;
```
(Import `RecognizedBbox` from `@ga10/shared`.)

(b) Add a `selectedId` state for overlay↔list selection sync:
```ts
  const [selectedId, setSelectedId] = useState<string | null>(null);
```

(c) Render the overlay ABOVE the block table when `previewImage && onSetBlockBbox`:
```tsx
  {previewImage && onSetBlockBbox && (
    <div style={{ marginBottom: 10, maxHeight: 280, overflow: 'auto', border: '1px solid var(--color-border)', borderRadius: 6 }}>
      <DocumentPreviewOverlay
        previewImage={previewImage}
        blocks={spec.pages.flatMap((p) => p.blocks)}
        selectedId={selectedId}
        onSelect={setSelectedId}
        onSetBbox={onSetBlockBbox}
      />
    </div>
  )}
```

(d) In the block table rows, highlight the selected row + add a binding input column (when `onSetBlockBinding`). On row click → `setSelectedId(b.id)`. Add to each `<tr>`: `onClick={() => setSelectedId(b.id)}` and a background when `b.id === selectedId`. Add a binding `<input>` cell:
```tsx
  {onSetBlockBinding && (
    <td style={{ padding: '4px 6px' }}>
      <input
        aria-label={t('blockBinding')}
        defaultValue={b.binding ?? ''}
        placeholder={t('blockBindingPlaceholder')}
        disabled={busy}
        onBlur={(e) => onSetBlockBinding(b.id, e.target.value)}
        onChange={(e) => onSetBlockBinding(b.id, e.target.value)}
        style={{ width: 120, fontSize: 11, height: 24, padding: '0 6px', border: '1px solid var(--color-border)', borderRadius: 4 }}
      />
    </td>
  )}
```

(e) Add a small palette/font editor (when `onSetBlockBbox` provided — i.e. the rich panel) — OPTIONAL minimal: show `spec.palette.primary` + `spec.fontFamily` read-only badges for v1 IF a palette-edit callback isn't wired. (Palette EDIT can be deferred; the mapper already applies `palette`→`theme`. For F3 v1, surfacing them read-only is enough — the user can adjust in the designer. Do NOT add palette-edit callbacks unless trivial.)

(f) In `CopilotCommandBox.tsx`, pass the new props to the panel:
```tsx
  previewImage={di.previewImage}
  onSetBlockBbox={di.setBlockBbox}
  onSetBlockBinding={di.setBlockBinding}
```

- [ ] **Step 4: Correr y ver que pasa**

`$env:TEMP='D:\Temp'; $env:TMP='D:\Temp'; pnpm --filter @ga10/web test src/components/reports/designer/copilot`
Expected: PASS (existing + new). NOTE: the binding input uses both `onChange` and `onBlur` — the test fires `change`; assert it fired with the value. If double-calling is an issue, keep only `onBlur` and change the test to `fireEvent.blur`.

- [ ] **Step 5: Typecheck + commit**

```bash
$env:TEMP='D:\Temp'; $env:TMP='D:\Temp'; pnpm --filter @ga10/web exec tsc --noEmit
git commit -am "feat(reports): mount preview overlay + binding edit in the review panel"
```

---

## Task 5: i18n

**Files:**
- Modify: `apps/web/messages/en.json`

- [ ] **Step 1: Añadir las claves**

Add to `reports.docImport` in `en.json`:
```json
"blockBinding": "Binding",
"blockBindingPlaceholder": "e.g. persona.nombre",
"previewTitle": "Detected structure",
```

- [ ] **Step 2: Propagar + commit**

```bash
$env:TEMP='D:\Temp'; $env:TMP='D:\Temp'; pnpm --filter @ga10/web i18n:sync
git add apps/web/messages
git commit -m "i18n(reports): F3 preview/binding strings"
```

---

## Task 6: Gate de verificación + docs

- [ ] **Step 1: Workspace typecheck** — `$env:TEMP='D:\Temp'; $env:TMP='D:\Temp'; pnpm -w typecheck` (4 paquetes 0 errores; ajenos pre-existentes verbatim).
- [ ] **Step 2: Lint** — `$env:TEMP='D:\Temp'; $env:TMP='D:\Temp'; pnpm --filter @ga10/web lint` (0 errores en archivos F3).
- [ ] **Step 3: Suite** — `$env:TEMP='D:\Temp'; $env:TMP='D:\Temp'; pnpm --filter @ga10/web test src/server/services/report-import.service.test.ts src/app/api/reports/ai/import-document src/components/reports/designer/copilot src/server/reports/import` (todo verde).
- [ ] **Step 4: Marcar F3** en el spec (`docs/superpowers/specs/2026-06-03-reports-document-import-to-template-design.md`): prefija el bullet `- **F3 — Review panel rico` con `✅ ` + ` (implementado — ver docs/superpowers/plans/2026-06-03-reports-document-import-f3-rich-panel.md)`.
- [ ] **Step 5: Commit** — `git add docs/... && git commit -m "docs(reports): mark F3 (rich review panel) complete"`.

---

## Notas de riesgo

- **Drag/resize en jsdom (Task 3):** `getBoundingClientRect` se mockea en el test; la matemática normalizada es la parte frágil. El criterio de aceptación (SE-resize → bbox esperado) la valida.
- **previewImage en base64:** se pasa en memoria (no se persiste como objeto S3 separado). Para imágenes hasta 10MB el base64 inflado va por el body de la respuesta — aceptable; si crece, considerar servirlo desde S3 (follow-up).
- **DOCX:** el `previewImage` llega por `recognize-converted` (la 1ª página del PDF convertido). El flujo async ya estaba; solo se añade el campo.
- **Palette EDIT diferido:** F3 v1 muestra paleta/fontFamily (read-only o editable mínimo); el ajuste fino se hace en el diseñador tras generar.
