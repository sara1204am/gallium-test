# Reports — Plan de mejoras por fases (reanudable)

> Alcance: puntos **#3, #4, #5, #8, #11** del roadmap de mejoras.
> Orden: **de lo menos invasivo a lo más fuerte**. Cada sub-paso es un commit limpio = punto de reinicio.
> Regla de oro: **todo es aditivo**. Props nuevos son opcionales con defaults que reproducen el comportamiento actual. Una plantilla vieja se ve idéntica.

---

## Cómo retomar tras un corte (PROTOCOLO DE REINICIO)

1. Leer la **tabla de estado** de abajo: la primera casilla `[ ]` sin marcar es donde se sigue.
2. Confirmar el baseline verde antes de continuar:
   ```
   pnpm --filter ./apps/web typecheck
   pnpm --filter ./apps/web test
   ```
3. `git log --oneline -15` → el último commit `rpt-mejoras:` indica la última fase cerrada.
4. Continuar en el primer sub-paso sin marcar. Marcar `[x]` y commitear al cerrarlo.
5. Nunca empezar una fase nueva con tests en rojo: arreglar antes de avanzar.

**Convención de commit:** `rpt-mejoras(<fase>): <qué>` — ej. `rpt-mejoras(1A): empty state con CTAs en lista de plantillas`.

---

## Tabla de estado

| Fase | Punto | Invasividad | Estado |
|------|-------|-------------|--------|
| 0    | Baseline       | — | [x] verde |
| 1    | #4 Empty states + miniaturas | muy baja (UI aislada) | [x] 1A·1B·1C |
| 2    | #3 Lint pre-publicación | baja (aditivo + gate) | [x] 2A·2B·2C |
| 3    | #5 Acordeón + command palette | media (refactor designer) | [x] 3A·3B·3C (TODO) |
| 4    | #8 Bandas / subtotales | alta (4 renderers) | [x] 4A·4B·4C·4D·4E·4F |
| 5    | #11 Pivote / cross-tab | muy alta (tipo nuevo + 4 renderers) | [x] 5A·5B-5G — TODO COMPLETO 🎉 |

---

## FASE 0 — Baseline (red de seguridad)

- [ ] `git status` limpio o stash de lo no relacionado.
- [ ] `pnpm --filter ./apps/web typecheck` verde.
- [ ] `pnpm --filter ./apps/web test` verde (anotar nº de tests que pasan como referencia).
- [ ] Commit/tag de partida (opcional): `rpt-mejoras(0): baseline verde`.

**DoD:** sé el estado exacto del que parto; cualquier rojo posterior es mío.

---

## FASE 1 — #4 Empty states + miniaturas reales  · *menos invasivo*

Solo UI de la sección reports; sin tocar tipos compartidos, servidor ni renderers.

- [x] **1A — Empty state con acciones.** ✓ commit `234da1f0`. Reemplazar el `<tr>` de texto en
  `apps/web/src/app/(dashboard)/reports/templates/TemplatesTable.tsx:385-391`
  por `components/portal/ui/EmptyState.tsx` (icono + título + desc + CTAs:
  wizard / plantilla en blanco / galería). i18n en los 7 locales (`reports.templates.*`).
  RTL test: CTAs presentes. → commit `rpt-mejoras(1A)`.
- [x] **1B — Miniaturas reales en la lista.** ✓ commit `a27a27fc`. Reusar `designer/presets/LayoutThumbnail.tsx`
  (ya renderiza `CanvasElement[]` sin assets). Pasar los elementos de la página 0 del
  `canvasJson` desde `templates/page.tsx` a la tabla. Fallback: placeholder si no hay canvas.
  Test: render con elementos mock. → commit `rpt-mejoras(1B)`.
- [x] **1C — Anuncio de features ocultas.** ✓ commit `2417abaa`. Tarjetas en el hub `reports/page.tsx`
  para wizard, AI-cron (`subscription/CronBuilder`), doc-import (paperclip del copilot)
  y formato condicional. i18n ×7. → commit `rpt-mejoras(1C)`.

**DoD fase 1:** typecheck + test verdes; lista con miniaturas y empty state accionable; sin cambios en server/tipos.

---

## FASE 2 — #3 Lint de plantilla pre-publicación  · *baja*

Núcleo puro nuevo + badge UI + gate de servidor (warnings no bloquean, errors sí).

- [x] **2A — Núcleo puro + tests.** ✓ commit `b25e8478` (13 tests). Nuevo `packages/shared/src/reports/lint-template.ts`:
  `lintCanvas(canvas, datasources): LintIssue[]`
  (`{ severity:'error'|'warning', code, elementId?, pageId?, message }`).
  Reglas: elemento fuera del área imprimible (size+margins), binding/datasourceId inexistente,
  datasource sin `model`/`url`/`queryKey` (reusar lógica de `describeDatasource` del
  `DataLineagePanel`), tabla/chart sin columnas. Unit tests por regla. → commit `rpt-mejoras(2A)`.
- [x] **2B — Badge + panel en el designer.** ✓ commit `2fa29183`. Contador de issues junto al botón
  "Publicar cambios" (`DesignerToolbar.tsx:559`); panel con la lista; click → `SET_SELECTION`
  del elemento. i18n ×7. RTL test. → commit `rpt-mejoras(2B)`.
- [x] **2C — Gate en publicación.** ✓ (3 tests). `publishTemplateVersion` (`server/reports/publish-template.ts`)
  corre `lintCanvas`; si hay `error` → 422 con issues. Warnings no bloquean. Test de servidor.
  → commit `rpt-mejoras(2C)`.

**DoD fase 2:** publicar una plantilla con error la bloquea con mensaje claro; plantillas válidas publican igual que antes.

---

## FASE 3 — #5 Acordeón + command palette  · *media (refactor de UI core)*

Refactor del inspector (2042 líneas) + atajo nuevo. No toca renderers ni datos.

- [x] **3A — TabView → Accordion.** ✓ commit `8d770458`. En `properties/PropertiesPanel.tsx:2018-2035`
  cambiar SOLO el contenedor `<TabView>` por `<Accordion multiple>` de PrimeReact,
  **reutilizando** `PositionTab`/`StyleTab`/`DataTab`/`ElementTab` sin tocar su lógica de dispatch.
  Persistir secciones abiertas en `localStorage`. Test: el acordeón sigue despachando los
  mismos `UPDATE_ELEMENT`. → commit `rpt-mejoras(3A)`.
- [x] **3B — Command palette (Ctrl+K).** ✓ commit `cfeacfba`. Nuevo `designer/CommandPalette.tsx` montado en
  `DesignerWorkspace.tsx`; binding `Ctrl+K` (libre) en `hooks/useReportKeyboard.ts`.
  Catálogo mapeado al `CanvasAction` union (alinear, z-order, duplicar, insertar, cambiar
  página, undo/redo, abrir galería…). i18n ×7. RTL: abre/filtra/ejecuta. → commit `rpt-mejoras(3B)`.
- [x] **3C — DnD de secciones del acordeón.** ✓ commit `3988e092`. Acordeón propio sortable
  (dnd-kit) con drag-handle aislado + orden persistido en localStorage. Reemplazó el
  PrimeReact Accordion (que no permite envolver sus AccordionTab para arrastrar).

**DoD fase 3:** inspector en acordeón funcional; Ctrl+K abre el palette y ejecuta acciones reales; cero regresión en edición de propiedades.

---

## FASE 4 — #8 Bandas / secciones repetibles + subtotales  · *alta (4 renderers en sync)*

Clave: **un modelo de filas compartido** para que los 4 motores no diverjan.

- [x] **4A·4B·4C·4D·4E·4F — TODOS ✓.** Helper `table-row-model.ts` (4A, 9 tests) + designer
  TableElement (4B) + frontend-engine (4C) + backend-html (4D, +test) + DOCX paridad (4E) +
  UI groupBy/subtotales/total (4F). Commits 215340b7→0455b760.
  _Helper original abajo:_
- [~] **4A — Helper compartido + agregaciones + tests.** En `packages/shared/src/reports/render-utils.ts`:
  `buildTableRowModel(rows, columns, { groupBy, subtotals, aggregations })` → lista plana tipada
  `{ kind:'group-header'|'data'|'subtotal'|'grand-total', ... }`; agregaciones SUM/AVG/COUNT/MIN/MAX.
  Unit tests exhaustivos. → commit `rpt-mejoras(4A)`.
- [ ] **4B — Designer renderer.** Consumir `buildTableRowModel` en
  `designer/elements/TableElement.tsx`. Props nuevos opcionales; sin props = igual que hoy. → commit `4B`.
- [ ] **4C — Frontend @react-pdf.** Mismo modelo en `server/reports/engine/frontend-engine.ts` (caso table). → commit `4C`.
- [ ] **4D — Backend HTML/Puppeteer.** Mismo modelo en `packages/shared/src/reports/backend-html-renderer.ts`. → commit `4D`.
- [ ] **4E — DOCX (paridad).** `server/reports/engine/docx-engine.ts` — añadir grouping/subtotales
  (hoy no los tiene) usando el mismo modelo. → commit `4E`.
- [ ] **4F — Properties UI.** Sección para `groupBy` / subtotales / función de agregación. i18n ×7. → commit `4F`.

**DoD fase 4:** una tabla agrupada con subtotales se ve igual en los 4 motores; tablas sin agrupar idénticas a hoy. Snapshot por motor con un fixture común.

---

## FASE 5 — #11 Tabla pivote / cross-tab  · ✅ COMPLETA (5A f97af145 · 5B-5G 9c581b78)

> buildPivotModel (5A, 7 tests) + tipo 'pivot' + PivotElement designer + 4 renderers
> (frontend/backend/docx) + properties + i18n×7. Verificado: shared 98/98, web 25/25.

### _Detalle original:_
## FASE 5 — #11 Tabla pivote / cross-tab  · *más fuerte (tipo nuevo end-to-end)*

Sigue el patrón de referencia del elemento `number`. Reusa las agregaciones de la fase 4.

- [ ] **5A — Cómputo compartido + tests.** `buildPivotModel(rows, { rowField, colField, valueField, agg })`
  en `render-utils.ts` (reusa agregaciones de 4A). Unit tests. → commit `5A`.
- [ ] **5B — Registro del tipo.** `type 'pivot'` en `packages/shared/src/types/reports.ts` +
  entrada en `designer/elementConfig.ts` (icono, defaults). → commit `5B`.
- [ ] **5C — Designer renderer.** `designer/elements/PivotElement.tsx` + ruteo en `ElementRenderer`. → commit `5C`.
- [ ] **5D — Frontend @react-pdf.** caso `pivot` en `frontend-engine.ts`. → commit `5D`.
- [ ] **5E — Backend HTML.** caso `pivot` en `backend-html-renderer.ts`. → commit `5E`.
- [ ] **5F — DOCX.** caso `pivot` en `docx-engine.ts`. → commit `5F`.
- [ ] **5G — Properties UI + i18n.** Selección fila/columna/valor + agregación. i18n ×7. → commit `5G`.

**DoD fase 5:** insertar un pivote desde la paleta, configurarlo y verlo idéntico en los 4 motores; ninguna plantilla existente afectada.

---

## Notas transversales

- **i18n:** usar la skill `add-translation-key` para propagar a los 7 locales (no editar a mano locale por locale).
- **Sin `any`** (regla del repo). Tipos nuevos en `@ga10/shared`.
- **CSRF** en toda mutación (ya lo maneja `getCsrfToken`).
- **Verificación por fase:** `pnpm --filter ./apps/web typecheck` + `pnpm --filter ./apps/web test` antes de cerrar cada fase. Para 4 y 5, además un render real de PDF/DOCX de prueba.
- **Dependencias:** ninguna nueva (dnd-kit, PrimeReact Accordion, vitest ya presentes).
