# Diseño — Importar documento → plantilla editable (AI Assistant del diseñador de reportes)

**Fecha:** 2026-06-03
**Rama:** `feat/reports-development`
**Estado:** Aprobado (diseño) — pendiente de plan de implementación

## Requerimiento

> Como usuario, quiero subir un PDF, imagen o captura de pantalla de un reporte
> existente para que el sistema genere automáticamente una plantilla editable que
> pueda reutilizar y modificar.

La funcionalidad se incorpora **dentro del AI Assistant existente del diseñador de
reportes**, evolucionándolo para aceptar archivos adjuntos (botón de carga + drag &
drop) además de prompts de texto. El usuario puede combinar archivo + instrucción
(*"Apply this layout to the current report"*, *"Modernize this design"*) o solo
subir el documento.

### Constraint de contexto (importante)

- **IA siempre disponible / online.** Se descartó el requisito original de "base
  sin IA / entornos air-gapped". Hay un único nivel de capacidad con IA disponible.
- Buena parte ya existe pero **construida al revés** de lo deseado: el endpoint
  `POST /api/reports/ai/recognize-template` (`template-recognizer.ts`) es **LLM-first**
  para imágenes y devuelve `canvasJson` crudo; PDF/DOCX se rechazan (residuo §19 del
  `REPORTS_MODULE_REMEDIATION_REPORT.md`). Este diseño **refactoriza** esa pieza.

### Decisiones tomadas en brainstorming

1. **Motor PDF/Word: híbrido (más preciso).** PDF/DOCX → extraer capa de texto real
   + posiciones de forma determinista, IA clasifica/estructura. Imágenes/capturas →
   vision LLM.
2. **Preview: panel de revisión dedicado** antes de generar la plantilla definitiva.
3. **Multi-página: límite configurable** (tope N páginas; el usuario elige el rango
   antes de analizar).
4. **Decisión A — spec posicional, no flow.** Para reproducir fielmente el documento
   original se usa un artefacto con bounding boxes (posiciones del origen), no el
   motor de flujo `buildCanvasFromSpec` (que reordena top-to-bottom y perdería la
   fidelidad espacial). El motor de flow se conserva intacto para el wizard.
5. **Decisión B — worker = extracción, web = IA.** El worker no tiene la provider-policy
   de IA; el parseo/rasterizado pesado corre en el worker, la estructuración LLM en web.

> **Actualización F2 (2026-06-03): RASTERIZAR → VISIÓN, alineado al brief §19.**
> El brief §19.1 manda explícitamente: *PDF/DOCX → convertir a imagen (PNG) → `runVision`*
> (mismo camino de visión que la imagen de F1). Por eso se descarta el enfoque de
> "extracción de texto + LLM-texto" que se había considerado. **Principio: la visión
> SIEMPRE corre en web** (reusa `recognizeImageToSpec` → provider-policy + `ai_prompt_log`,
> §19-compliant); el worker, cuando se use, **solo rasteriza**. Split por formato:
> - **F2a — PDF (síncrono en web):** rasterizar 1ª página a PNG con `pdfjs-dist` +
>   `@napi-rs/canvas` en la ruta web → `recognizeImageToSpec` → `RecognizedSpec`. Sin
>   worker, sin migración. (Brief §19.1: "PDF → primera página como PNG".)
> - **F2b — DOCX (asíncrono con worker):** la ruta guarda el DOCX en S3 + crea fila
>   `ReportDocumentImport` + encola job → worker hace `LibreOffice` (DOCX→PDF→PNG) → sube
>   PNG a S3 → WebSocket → la web corre la visión sobre ese PNG (§19) → `RecognizedSpec`.
>   Requiere LibreOffice en el Docker del worker. (Las secciones "Worker" y
>   "Shared/DB → ReportDocumentImport" de abajo aplican a F2b.)

## Ubicación

Todo dentro del diseñador. Componente ancla: **`CopilotCommandBox`**
(`apps/web/src/components/reports/designer/copilot/CopilotCommandBox.tsx`), props
`{ canvasState, onApply }`. El resultado se aplica vía `onApply(canvas)` →
`dispatch(REPLACE_CANVAS)` del hook `useReportCanvas` (`apps/web/src/hooks/useReportCanvas.ts`,
es `useReducer`, no Zustand).

**Dos modos de aplicación** (selector en el panel de revisión):

- **Reemplazar el canvas actual** → `REPLACE_CANVAS` sobre la plantilla abierta
  ("apply this layout to the current report").
- **Crear plantilla nueva** → inserta un `ReportTemplate` y navega a
  `/reports/designer/{newId}` (ruta `apps/web/src/app/(dashboard)/reports/designer/[id]/page.tsx`,
  que ya soporta el patrón create+redirect).

## Flujo end-to-end

```
[Adjuntar archivo en AI Assistant]  (PDF · DOCX · imagen · captura)
   → Validación (mime + magic bytes + tamaño)
   → Extracción         (PDF/DOCX: worker · imagen: directo a web)
   → Estructuración IA  (PDF/DOCX: texto+posiciones → LLM texto · imagen: vision LLM)
   → RecognizedSpec     (artefacto unificado: bloques posicionados)
   → Panel de revisión dedicado  (confirmar / reclasificar / borrar / ajustar bindings)
   → [Refinar con IA]   (opcional: modernizar, optimizar, reorganizar, legibilidad…)
   → Generar plantilla  (mapper determinista Spec → CanvasState)
   → Aplicar: reemplazar canvas actual  ·  o crear plantilla nueva y abrir diseñador
```

El paso **Refinar con IA** es opcional y no bloquea: opera sobre el `RecognizedSpec`
ya corregido y vuelve a renderizar el preview. Reusa el camino de estructuración LLM
con un prompt distinto (presets: Modernizar / Optimizar espacios / Reorganizar /
Mejorar legibilidad / Lineamientos corporativos + instrucción libre).

## Artefactos por etapa

1. **Upload** → archivo crudo validado (mime + magic bytes + size cap), guardado a
   object storage (MinIO/S3) con key temporal.
2. **ExtractionResult** (worker para PDF/DOCX; trivial para imagen):
   ```ts
   ExtractionResult = {
     format: 'pdf' | 'docx' | 'image',
     pages: [{
       index, widthPt, heightPt,
       previewImageKey?,                 // raster de la página (PDF) / la imagen / thumbnail HTML (DOCX)
       textItems?: [{ text, bbox }],     // PDF: texto con posiciones (pdfjs)
       htmlStructure?: string,           // DOCX: HTML semántico (mammoth)
     }]
   }
   ```
3. **RecognizedSpec** (artefacto unificado — schema Zod en `packages/shared`):
   ```ts
   RecognizedSpec = {
     pages: [{
       size, orientation,
       blocks: [{
         id, type,            // text|table|image|qr|signature|chart|fields|barcode|shape…
         bbox: { x, y, w, h },// normalizado 0..1 relativo a la página
         role,                // header|body|footer
         text?, binding?,     // contenido o sugerencia de binding ({{variable}})
         confidence,          // 0..1, se muestra en revisión
         style?,              // color/fuente/align detectados
       }]
     }],
     palette: { primary, secondary, background },
     fontFamily,
     detectedVariables: string[],        // {{var}} → sugerencias de parámetros/campos
   }
   ```
4. **RecognizedSpec editado** (cliente) — tras correcciones del usuario en el panel.
5. **ReportTemplate (draft)** — el mapper `recognition-to-canvas.ts` escala bbox→puntos,
   mapea `type`→`ElementType` (uno de los 10), aplica paleta como `theme`, corre una
   pasada ligera de anti-solapamiento, y produce `CanvasState`. Variables detectadas
   → datasource placeholder + `ParameterDef`s.
6. **Apertura en diseñador** — `REPLACE_CANVAS` (reemplazar) o create+navigate (nueva).

## Componentes

### Cliente (designer)

- **`CopilotCommandBox`** extendido — dropzone + botón adjuntar + chip de archivo
  (nombre/formato/quitar). La instrucción de texto enruta la intención (file + "apply
  to current" → modo reemplazar; file solo → el panel pregunta el modo).
- **`DocumentImportReviewPanel`** (nuevo) — original a la izquierda con cajas
  numeradas (overlays de bbox), lista de bloques a la derecha con tipo editable,
  confianza (color), binding sugerido; acciones: reclasificar, borrar, incluir/excluir;
  selector de modo de aplicación; presets de refinamiento + texto libre.
- **`useDocumentImport`** (hook nuevo) — máquina de estados
  `idle→uploading→extracting→structuring→review→generating` + suscripción WebSocket al
  progreso del job del worker; cancelable.

### Servidor (web)

- `POST /api/reports/ai/import-document` — valida (mime+magic bytes+size), guarda a
  object storage, encola job (PDF/DOCX) o llama vision directo (imagen). Thin + Zod
  `.strict()` + `withAuth` + rate-limit (patrón de `recognize-template`).
- `POST /api/reports/ai/import-document/refine` — pasada de refinamiento sobre el spec.
- `POST /api/reports/ai/import-document/generate` — mapper → CanvasState → crea/actualiza
  plantilla.
- `report-import.service.ts` — orquestación (capa service; sin lógica en el route,
  cumple `rules/server-layer.md`).
- `recognition-to-canvas.ts` — mapper determinista `RecognizedSpec` → `CanvasState`.
- Prompts: `report-document-structurer.ts` (LLM texto para PDF/DOCX) + evolucionar
  `report-recognizer.ts` (vision) para emitir `RecognizedSpec` en vez del `canvasJson`
  crudo actual.
- Provider-policy: agregar task de **texto** para estructuración (además de la task
  de vision existente).

### Worker

- `analyze-document.queue.ts` (productor, lado web) + `analyze-document.job.ts`
  (consumidor) — extracción pesada: PDF vía `pdfjs-dist` (texto+posiciones + raster de
  página), DOCX vía `mammoth`; emite progreso + resultado vía
  `hub.emit('user:{userId}', 'job:complete', …)`. Registrado en `apps/worker/src/index.ts`.
  Sigue el patrón de `ocr.job.ts` / `parse-doc.job.ts`.

### Shared / DB

- `packages/shared` — schemas/tipos Zod `RecognizedSpec`, `ExtractionResult`, tipos del
  job (compartidos cliente↔servidor).
- Reusa `ai_prompt_log` (spend tracking, cumple §19).
- **Nueva tabla `ReportDocumentImport`** (migración Prisma): `id, ownerId, status,
  format, pageCount, specJson, error, createdAt` — para que la revisión sobreviva
  recargas y el resultado sea consultable (no solo WebSocket efímero).

## Dependencias técnicas

- **Ya presentes** (worker): `mammoth`, `tesseract.js`, `sharp`, `puppeteer`,
  `pdf-parse`, `pdf-lib`.
- **A agregar:** `pdfjs-dist` (texto **con posiciones** + render de página, que
  `pdf-parse` no provee) y `file-type` (validación por magic bytes, exigida por
  `rules/security.md`).
- **IA:** reusa provider-policy (`runVision` para imagen, `llm()` para texto). Sin SDK
  de vendor directo, sin modelo hardcodeado, output validado con Zod, spend a
  `ai_prompt_log` (cumple §19).

## UX

- Adjuntar en el assistant (botón 📎 / arrastrar); chip con nombre+formato+quitar.
- Progreso visible (extrayendo → analizando) vía WebSocket; cancelable.
- Panel de revisión dedicado (ver Componentes).
- Botón "Refinar con IA" con presets + instrucción libre.
- Aplicar: **Reemplazar actual** o **Crear nueva**. Todo i18n (7 locales).

## Manejo de errores

- Archivo muy grande / formato no soportado / magic-byte mismatch → 400 antes de
  procesar.
- Rate-limit excedido → 429.
- JSON de IA inválido → `safeParse` → `BadRequestError` (patrón ya existente en
  `template-recognizer.ts`).
- Confianza baja → se muestra en revisión, **no** bloquea.
- Job del worker falla → evento de error por WebSocket con mensaje al usuario.
- Tope de páginas alcanzado → "procesadas N de M".
- Sin datasource detectado → plantilla con datasource placeholder + variables como
  parámetros; el cableado real queda en el data-builder existente.

## Testing

- **Unit:** parsers de extracción (fixtures PDF/DOCX → `ExtractionResult`), mapper
  `recognition-to-canvas` (sin solapamientos, escalado de bbox), schema `RecognizedSpec`,
  validación mime+magic.
- **Integración:** routes (Zod strict, rate-limit, auth) con IA mockeada (fixtures
  deterministas de `RecognizedSpec`).
- **Componente:** interacciones del `DocumentImportReviewPanel` (reclasificar, borrar,
  toggle modo de aplicación).
- **E2e (Playwright):** subir PDF fixture → revisar → generar → el diseñador abre con
  elementos.

## Plan incremental (cada fase es entregable)

- **F0 — Contratos & deps:** schemas `RecognizedSpec`/`ExtractionResult` en shared;
  agregar `pdfjs-dist` + `file-type`; task de texto en provider-policy.
- ✅ **F1 — Imagen end-to-end (máximo reuso):** refactor `recognizeTemplate` → emite
  `RecognizedSpec`; mapper `recognition-to-canvas`; route `import-document` para
  imágenes; review panel mínimo; aplicar (reemplazar / crear). **Entrega ya el caso
  imagen/captura completo.** (implementado — ver docs/superpowers/plans/2026-06-03-reports-document-import-f0-f1.md)
- **F2 — PDF/Word (RASTERIZAR → VISIÓN, ver Actualización F2 arriba):** dividido en:
  - ✅ **F2a — PDF (síncrono web):** rasterizar 1ª página (pdfjs-dist + @napi-rs/canvas) →
    `recognizeImageToSpec` (visión, §19) → mismo flujo review→generar de F1. Sin worker. (implementado — ver docs/superpowers/plans/2026-06-03-reports-document-import-f2a-pdf.md)
  - ✅ **F2b — DOCX (async worker):** LibreOffice (DOCX→PDF→PNG) en el worker + S3 + tabla
    `ReportDocumentImport` + WebSocket; la visión corre en web sobre el PNG (§19). (implementado — ver docs/superpowers/plans/2026-06-03-reports-document-import-f2b-docx.md; worker-en-Docker + LibreOffice verificados)
- ✅ **F4 — Refinar con IA (se implementa ANTES que F3):** `POST .../import-document/refine`
  `{ spec, instruction }` → `refineSpec` llama `llm().complete()` (texto, §19 + `ai_prompt_log`)
  con el spec actual + la instrucción → `RecognizedSpec` mejorado (validado con
  `recognizedSpecSchema`). Botón "Refinar con IA" en el panel con presets (Modernizar /
  Optimizar espacios / Reorganizar / Legibilidad / Lineamientos corporativos) + texto
  libre; `hook.refine(instruction)` → estado `refining` → re-render. Opera sobre el spec
  ya editado por el usuario. El `previewImage` no cambia. (implementado — ver docs/superpowers/plans/2026-06-03-reports-document-import-f4-refine.md)
- ✅ **F3 — Review panel rico (después de F4):** cambio base — los endpoints de
  reconocimiento devuelven `{ spec, previewImage }` (base64 PNG: la imagen subida, o el
  PNG de `rasterizePdfFirstPage` que hoy se descarta). `DocumentPreviewOverlay` (nuevo):
  `<img>` del original + overlays SVG por `bbox` (color por confianza, sincronía
  overlay↔fila) con **drag/resize completo** (reusa resize-handles + matemática de
  `CanvasElementHost`) que escribe el bbox normalizado al spec. Edición de binding +
  paleta/`fontFamily`. Métodos nuevos del hook: `setBlockBbox`, `setBlockBinding`,
  `previewImage`. Reusa mapper/generate/schema sin cambios. (implementado — ver docs/superpowers/plans/2026-06-03-reports-document-import-f3-rich-panel.md)
- **F5 — Hardening:** virus-scan job, i18n 7 locales, rate-limits, e2e Playwright,
  docs + AGENTS.

## Archivos de referencia (verificados)

| Área | Archivo |
|---|---|
| AI Assistant (UI) | `apps/web/src/components/reports/designer/copilot/CopilotCommandBox.tsx` |
| Canvas store / reducer | `apps/web/src/hooks/useReportCanvas.ts` (`REPLACE_CANVAS`) |
| Ruta del diseñador | `apps/web/src/app/(dashboard)/reports/designer/[id]/page.tsx` |
| Recognizer actual (a refactorizar) | `apps/web/src/server/reports/ai/template-recognizer.ts` |
| Route recognizer actual | `apps/web/src/app/api/reports/ai/recognize-template/route.ts` |
| Prompt vision | `apps/web/src/server/ai/prompts/report-recognizer.ts` |
| Motor de flow (se conserva) | `apps/web/src/server/reports/layout/layout-spec.ts` · `auto-layout.ts` |
| Patrón de job worker | `apps/worker/src/jobs/ocr.job.ts` · `parse-doc.job.ts` · `apps/worker/src/index.ts` |
| Provider policy IA | `apps/web/src/server/ai/providers/policy.ts` (`runVision`) |
| Reglas aplicables | `rules/security.md` (file uploads), `rules/server-layer.md`, brief §19 |
