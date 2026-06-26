# Plan — Exportar / Importar el JSON del canvas de reportes

**Fecha:** 2026-06-25
**Branch:** fix/reports
**Estado:** ✅ IMPLEMENTADO (2026-06-25) — typecheck limpio + tests verdes. Sin commit (pendiente autorización).

> Aterrizaje de `import.export.md` contra el código actual.

---

## Análisis del documento vs. estado actual

| Sección del `.md` | ¿Ya existe? | Detalle |
|---|---|---|
| **1. Exportar / Importar JSON del canvas** | ❌ **NO** | Es el trabajo real nuevo. No hay botón de exportar ni de importar JSON. |
| **2. Live Preview sin HTML de servidor** | ✅ **SÍ** | `LivePreviewPanel.tsx` ya renderiza el `canvasState` en cliente vía `ElementRenderer` + mockData de los datasources. |
| **3. Refinamiento con IA sobre el JSON importado** | ✅ **SÍ** | `AiAssistantDrawer` + `/api/reports/designer/copilot` + `AiActionProposal` ya hacen preview de cambios + aplicar (Fases 1–3 recién hechas). En cuanto el JSON esté en el canvas, el refinamiento IA **funciona solo**. |

**Matiz técnico:** el copilot **no** devuelve un `CanvasState` nuevo completo (como sugiere el `.md`); devuelve **ops** que se aplican sobre el canvas actual preservando lo no tocado. Es mejor así (no pierde trabajo). No hay que cambiarlo.

**Conclusión:** el alcance se reduce a **exportar e importar el JSON**. El resto ya está.

---

## Hechos del código (para fundamentar el diseño)

- **`CanvasState`** (`packages/shared/src/types/reports.ts`): `{ schemaVersion: 1; pages: CanvasPage[]; selectedPageId; selectedElementIds; theme?; header?; footer? }`.
- **`Datasource`** (mismo archivo): totalmente serializable a JSON.
- **Validación existente:** solo un zod **tolerante** inline en `…/copilot/route.ts` (`canvasSchema`, con `elements: z.unknown()`). **No** hay un `canvasStateSchema` robusto compartido.
- **`lintCanvas(canvas, datasources)`** (`packages/shared/src/reports/lint-template.ts`) → `{ issues, errorCount, warningCount }`. Valida calidad de diseño, **no** estructura — útil como chequeo secundario, no como validación de import.
- **`DesignerWorkspace`**: `const [datasources, setDatasources] = useState(initialDatasources)`; guarda con `onSaveCanvas(canvasState, datasources)`; aplica canvas con `dispatch({ type: 'REPLACE_CANVAS', canvas })`. Tiene `confirmDialog` (grupo propio) ya en uso.
- **`DesignerToolbar`**: grupos `groupEdit/Arrange/Layout/Page/Zoom/History/View`. El grupo **View** (atajos · datos · preview · asistente IA) es buen lugar para Export/Import.

---

## Alcance real (qué construir)

### A. Exportar JSON
Botón en la toolbar que descarga un archivo con un **envelope** versionado:
```jsonc
{
  "generator": "Gallium Reports Canvas",
  "version": "1",                 // versión del envelope de export
  "exportedAt": "<ISO>",
  "templateName": "...",
  "schemaVersion": 1,             // del CanvasState
  "canvasState": { ... },
  "datasources": [ ... ]
}
```
Descarga client-side (`Blob` + `<a download>`), nombre `slug(templateName)_canvas.json`.

### B. Importar JSON
File picker → leer → **validar** → **confirmar** (es destructivo) → aplicar:
- `dispatch({ type: 'REPLACE_CANVAS', canvas })` (undoable) + `setDatasources(importedDatasources)` + marcar **unsaved**.
- Toast de éxito / banner de error claro.

### C. Importar JSON desde el asistente IA — staging con preview + refinamiento
> **Confirmado:** el flujo de **staging** (preview + IA antes de aplicar) es **solo para la sección de IA**. Los botones de la **navbar (§A/§B) quedan con import directo + confirm**.

En el modo "Importar" del asistente, sub-elección (segmented): **Documento (PDF/imagen)** → IA reconoce → panel de revisión (existente) · **JSON del canvas** → **staging** (NO aplica directo).

Flujo del JSON en el asistente:
1. Elegir `.json` → validar (`parseEnvelope`). Si ok, **NO se aplica**: queda en `staged = { canvasState, datasources }`.
2. Se abre un **Dialog de staging** con un **preview real** (`LivePreviewPanel` del canvas staged) arriba.
3. Debajo, un **campo de IA**: el prompt ("aumentá una tabla", "títulos más grandes", "cambiá el color") va al **copilot sobre el `staged.canvasState`** (no el canvas vivo) → el resultado **actualiza el staged** y el preview se re-renderiza. Iterable.
4. Botones **Aplicar al diseño** (recién ahí `onImportCanvas` → `REPLACE_CANVAS` + datasources) / **Cancelar** (descarta el staged).

---

## Diseño técnico

### 1. Validación robusta del import (clave)
Crear un **`canvasStateSchema` zod en `@ga10/shared`** (`packages/shared/src/reports/canvas-schema.ts`) como **única fuente de verdad**:
- Valida `schemaVersion === 1`, `pages` (cada `CanvasPage` con `id/size/orientation/margins/elements`), cada `CanvasElement` (`id/type/x/y/w/h/visible/locked/props/style?`), `header/footer/theme` opcionales.
- Reusable en: (a) el handler de import, (b) reemplazar el `canvasSchema` tolerante de `…/copilot/route.ts` (endurece también esa entrada).
- Un `importEnvelopeSchema` que envuelve `{ canvasState: canvasStateSchema, datasources: datasourceSchema[] }` y tolera campos extra del envelope.
- Mensajes de error claros (qué falló) para mostrarle al usuario, no un crash.

### 2. Handlers en `DesignerWorkspace` (tiene dispatch + setDatasources + confirm)
- **`applyImportedCanvas(canvasState, datasources)`** (compartido por navbar y asistente): `REPLACE_CANVAS` + `setDatasources` + `setSaveStatus('unsaved')`.
- `parseEnvelope(text)`: `JSON.parse` → `importEnvelopeSchema.safeParse` → `{ ok, canvasState, datasources } | { error }` (mensaje claro; `schemaVersion` ≠ 1 → "versión no soportada"). Reutilizable por ambos puntos de entrada.
- `handleExportJson()`: arma el envelope con `canvasState` + `datasources` + `templateName` → descarga.
- `handleImportJson(file)` (navbar): `parseEnvelope` → error → toast; ok → `confirmDialog` ("Importar reemplaza el diseño y los orígenes de datos actuales") → `applyImportedCanvas`.
- Pasa `onExportJson` / `onImportJson` a la toolbar y `onImportCanvas={applyImportedCanvas}` al asistente.

### 3. UI en `DesignerToolbar` (navbar)
- En el grupo **View**, un **ToolMenu** "Archivo" (ícono `pi-file`) con: **Exportar JSON** · **Importar JSON** (patrón de los `ToolMenu` existentes). Un `<input type="file" accept="application/json">` oculto dispara el import. Tooltips i18n.

### 3-bis. UI en `AiAssistantDrawer` (modo Importar)
- Sub-segmented en modo Importar: **Documento** (PDF/imagen — flujo actual con IA) · **JSON del canvas**.
- En "JSON": dropzone que acepta `.json`; al cargar → `parseEnvelope` (vía un callback/util compartida) → si ok, `onImportCanvas(canvasState, datasources)` → `setMode('edit')` + feedback "JSON importado — ¿qué querés cambiar?" (auto-focus en el prompt). Si error → banner.
- El `parseEnvelope` debe ser **client-safe** (vive junto al schema en `@ga10/shared`, que ya es isomórfico) para usarlo en el drawer sin tocar server.

### 4. Confirmación + undo
- Import es **destructivo en parte**: `REPLACE_CANVAS` es undoable (Ctrl+Z), pero `setDatasources` **no** entra al undo del canvas. Por eso **confirmamos antes** y dejamos el doc en `unsaved` (no se persiste hasta Guardar). Se documenta esta limitación.

### 5. i18n ×7
Claves nuevas: botones (exportJson/importJson/fileMenu), toasts (exported/imported), confirm (título/mensaje/aceptar), errores (invalidJson/invalidSchema/unsupportedVersion).

---

## Archivos a tocar

| Archivo | Cambio |
|---|---|
| `packages/shared/src/reports/canvas-schema.ts` | **Nuevo** — `canvasStateSchema` + `datasourceSchema` + `importEnvelopeSchema` + `parseEnvelope()` (zod, client-safe) |
| `apps/web/src/components/reports/designer/DesignerWorkspace.tsx` | `applyImportedCanvas` + `handleExportJson` / `handleImportJson` + confirm; props a toolbar y asistente |
| `apps/web/src/components/reports/designer/toolbar/DesignerToolbar.tsx` | ToolMenu "Archivo" (Export/Import) + input file oculto + props |
| `apps/web/src/components/reports/designer/AiAssistantDrawer.tsx` | Modo Importar: sub-elección Documento/JSON; dropzone `.json` → cargar → preview → modo Editar + invitar prompt; prop `onImportCanvas` |
| `apps/web/src/app/api/reports/designer/copilot/route.ts` | (opcional) reusar `canvasStateSchema` en vez del `canvasSchema` tolerante |
| `apps/web/messages/*.json` ×7 | Claves: navbar (export/import), asistente (sub-modo JSON, feedback), toasts/confirm/errores |
| (tests) | `canvasStateSchema`/`parseEnvelope` (acepta válido, rechaza malformado) + handlers |

---

## Decisiones (confirmadas con el usuario)
1. **Navbar:** Export + Import JSON en la toolbar (ToolMenu "Archivo"). ✅
2. **Asistente IA:** además, importar JSON como otra opción del modo Importar (junto a PDF/imagen), con flujo **cargar → preview → preguntar al prompt**. ✅
3. **Validación:** `canvasStateSchema` zod compartido + `parseEnvelope` client-safe.
4. **Confirmación:** navbar = sí (confirm, fuera de contexto IA); asistente = no (la carga es el preview y es undoable).

## Riesgos y mitigaciones
- **JSON malformado / malicioso** → zod estricto + try/catch; nunca `REPLACE_CANVAS` sin validar. React escapa el contenido renderizado.
- **Mismatch de versión** (`schemaVersion`) → rechazo explícito con mensaje (no auto-migración en v1).
- **Datasources con PII en el archivo exportado** → es decisión del usuario (descarga local); se puede ofrecer "exportar sin sampleData" como opción futura.
- **Undo de datasources** → no cubierto por el undo del canvas; se mitiga con confirm + estado unsaved.

## Fuera de alcance (v1)
- Migración de versiones antiguas / merge (import **reemplaza**, no fusiona).
- Export selectivo (solo una página, o sin `sampleData`).

## Invariantes
- "Lienzo en blanco" y demás flujos no cambian.
- Sin commit/push hasta autorización.
