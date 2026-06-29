# Plan — Wizard "Crear reporte": diseño con IA orientado al objetivo (1 sola llamada IA)

**Fecha:** 2026-06-25 (rev. 3 — IA solo decide la estructura; resto determinista)
**Branch:** fix/reports
**Estado:** ✅ IMPLEMENTADO (2026-06-25) — typecheck limpio + tests verdes. Sin commit (pendiente autorización).

---

## Problema

En el **último step** del wizard (`WizardStepLayout`) hay dos tarjetas: **Diseñar con IA** y **Lienzo en blanco**. Al hacer click en IA, el wizard **genera de inmediato** y navega al designer, **sin que el usuario sepa ni controle qué se va a crear**. Se percibe como **aleatorio**.

**Objetivo:** que el usuario pueda **especificar la intención** del reporte y **entienda qué generó la IA**, sin trasladarle decisiones técnicas. "Lienzo en blanco" queda idéntico.

## Decisión arquitectónica clave (de la observación del usuario)

**La IA participa SOLO en decidir la estructura** (el *spec* semántico). **Todo lo demás es determinista** y ya está implementado (`buildCanvasFromSpec`, validación de spec, geometría).

- **Una sola llamada a IA** por generación.
- El **spec** se guarda; el **canvas** se arma localmente en el server (sin IA, sin tokens, sin espera).
- El usuario **revisa el resultado real** (el canvas en el designer) + un **panel que explica qué se generó**, con opción de **Regenerar**.

> **Opción elegida: B** — generar → construir → caer en el designer → panel explicativo encima.
> Ventajas vs. revisar un wireframe en el wizard (opción A): el preview es el **canvas real** (máxima fidelidad, no un esquema), el usuario llega más rápido a donde va a trabajar, se elimina el componente wireframe y no hace falta endpoint extra de build.
> *(Opción A — wireframe + confirmar dentro del wizard — queda documentada como alternativa; cambiar a A sería mover el panel al wizard y construir el canvas recién al confirmar.)*

## Principios de UX (de las observaciones previas, vigentes)

1. **Lenguaje de negocio, no de componente.** Se pregunta **qué quiere obtener** (analizar datos, ver indicadores, exportar un reporte formal, consultar el detalle de un registro), no "Dashboard/Listado/Resumen". Mapeo a KPIs/tabla/gráfico/ficha **interno**.
2. **Automático por defecto; lo avanzado, oculto.** No se muestra el switch Auto/Personalizado de entrada: por defecto es **automático** (la IA decide). Las opciones avanzadas (orientación, agrupación, KPIs, gráficos, estilo) viven detrás de un enlace **⚙ Opciones avanzadas** (la mayoría no las toca → menos decisiones al inicio).
3. **El preview es el canvas real** + un **panel explicativo** con dos partes: **(a) qué generó** ("4 KPIs, gráfico mensual, tabla agrupada por vendedor, totales") y **(b) por qué** ("Detectamos columnas numéricas y de fecha, por eso se incluyó un gráfico temporal y KPIs de resumen"). El "por qué" es **determinista** (derivado del spec + tipos de columna) y aumenta la confianza: el usuario entiende que no fue aleatorio.
4. **Propuesta confirmable post-generación.** El panel permite **Seguir editando** o **Regenerar** (nueva llamada IA → reemplaza el canvas). Reduce la sensación de aleatoriedad sin un paso de confirmación previo.
5. **Estilo de negocio, no color picker.** Estilos "Profesional / Corporativo / Moderno" (mapeados a `primaryColor` internamente). El color fino se ajusta en el designer.
6. **Campo de intención guiado.** "**¿Qué información es importante destacar?**" con ejemplos clickeables ("resaltar clientes con deuda alta", "mostrar tendencias mensuales", "comparar sucursales", "priorizar registros vencidos").

---

## Cómo funciona hoy (contexto técnico)

- **UI:** `apps/web/src/components/reports/wizard/WizardStepLayout.tsx`
  - `generateLayout()` → fetch a `ai-generate-layout` con `name/description/rowMode/columns/sampleData`; al volver `onFinish(layout)` (navega vía `finish` → designer).
  - `handleManual()` (blanco) → `onFinish(null)`. **No se toca.**
- **Endpoint:** `apps/web/src/app/api/reports/wizard/ai-generate-layout/route.ts`
  - El modelo emite un **spec semántico** (validado) y **luego** `buildCanvasFromSpec` arma el canvas. Hoy devuelve **solo el canvas**. → Lo haremos devolver **`{ spec, canvas }`**.
- **Spec:** `apps/web/src/server/reports/layout/layout-spec.ts` — `title/subtitle/primaryColor` + bloques `kpiRow`, `table` (`groupBy`/`showTotals`), `chart`, `fields`, `text`, `spacer`. **El spec es la fuente del texto del panel explicativo.**
- **Motor:** `apps/web/src/server/reports/layout/auto-layout.ts` — geometría cableada a **A4 vertical**; constantes module-level usadas solo dentro de `buildCanvasFromSpec`; `newPage()` fija `portrait`.
- **Designer:** `DesignerWorkspace` ya carga `initialDatasources`; puede **reconstruir el payload** (columns/sampleData) para "Regenerar".

---

## Flujo revisado (Opción B)

Último step → 2 tarjetas: **Diseñar con IA** / **Lienzo en blanco** (blanco sin cambios).
Click IA → **una sola pantalla de configuración** (no más wireframe ni paso de confirmación previo):

### En el wizard — Configurar intención (1 micro-paso)

- **"¿Qué querés obtener de este reporte?"** — tarjetas en lenguaje de negocio:

  | Objetivo (lo que ve el usuario) | rowMode | Estructura interna |
  |---|---|---|
  | **Analizar datos** (comparar, tendencias) | multiple | KPIs + gráfico + tabla |
  | **Ver indicadores clave** | multiple | KPIs prominentes + gráfico |
  | **Reporte formal para exportar/imprimir** | multiple | Tabla limpia + totales, estilo formal |
  | **Consultar el detalle de un registro** | single | Ficha de campos (`fields`) |

  *(Con `rowMode: 'single'` solo aplica "detalle" → auto-seleccionado.)*

- **"¿Qué información es importante destacar?"** — textarea guiada con **chips dinámicos** derivados de las columnas reales del datasource (numérica → "valores más altos", fecha → "tendencia por…", texto → "comparar por…"), con fallbacks genéricos. Siempre visible.
- **⚙ Opciones avanzadas** (enlace colapsado, cerrado por defecto), organizadas en grupos para facilitar:
  - **Contenido** (solo multi): **¿Qué querés ver?** (Tablas/Gráficos/Ambos/Sin definir) · **Cantidad de KPIs**.
    - Sub-grupo **Tablas** (si Tablas/Ambos): Cantidad de tablas · Máx. columnas · Agrupar por · Incluir totales.
    - Sub-grupo **Gráficos** (si Gráficos/Ambos): Cantidad de gráficos · Tipo preferido (Auto/Barras/Líneas/Circular).
  - **Presentación** (siempre): Orientación · Tamaño de página (A4/Carta/Oficio) · Densidad (Cómoda/Compacta) · Estilo (Profesional/Corporativo/Moderno).
  - Si no se toca nada, todo queda en **automático**. El backend hace **filtrado determinista** por "¿Qué querés ver?" y por "Cantidad de KPIs = ninguno".
- Botón: **Generar reporte** → 1 llamada IA.

### Generación (1 llamada IA, resto determinista)

```
Generar reporte
  → POST ai-generate-layout (config)         [IA: produce SPEC]
  → server: buildCanvasFromSpec(spec)        [determinista: SPEC → CANVAS]
  → devuelve { spec, canvas }
  → POST finish (canvas)                      [crea la plantilla]
  → navega al designer
```

### En el designer — Panel explicativo (post-generación)

- Al montar con origen "IA", se muestra un **banner informativo en la parte superior** del canvas con dos secciones y **solo un botón de cerrar (✕)** — sin Regenerar ni Seguir editando:
  - **Qué generó** (resumen): *"4 KPIs (Total, Promedio…), gráfico de barras de ventas por mes, tabla agrupada por vendedor con totales."*
  - **¿Por qué se generó esto?** (racional determinista): *"Detectamos columnas numéricas y de fecha, por eso se incluyó un gráfico temporal y KPIs de resumen."*
- El **preview es el canvas real** detrás del banner (no hace falta wireframe).

---

## Alcance del trabajo

### 1. Frontend — wizard (`WizardStepLayout`)

- Estado `mode: 'choose' | 'configure'`, `aiConfig`.
- Pantalla `configure`: objetivo (cards) + campo "destacar" con chips + **⚙ Opciones avanzadas** colapsable (orientación/incluir/agrupar/estilo). Sin tocar avanzadas = automático.
- `generarReporte()`: POST `ai-generate-layout` (config) → `{ spec, canvas }` → guardar `{ payload, summary }` para el handoff → `onFinish(canvas)`.
- `handleManual()` intacto.

### 2. Backend — extender el endpoint existente (sin endpoints nuevos)

- **`ai-generate-layout/route.ts`**:
  - `bodySchema` + opcionales: `goal` (enum), `highlight` (≤500), `orientation` (`portrait|landscape`), `include` (`{kpis,charts,totals}` partial), `groupBy`, `style` (`professional|corporate|modern`). (Sin estos = automático; no hay flag `controlLevel`.)
  - Respuesta: **`{ canvas, explain }`** (hoy solo `canvas`). `explain` = salida estructurada de `describeSpec` (no prosa) para i18n en el cliente.
  - Pasa `orientation`/`style` a `buildCanvasFromSpec`; **refuerzo determinista**: si el usuario forzó `groupBy`/`totals`/`style`, parchar el spec antes de construir.
- **`wizard-layout-generate.ts`**: el `userPrompt` traduce el **objetivo de negocio** a directivas ("**Analizar datos** → priorizá KPIs + gráfico + tabla"), suma **"destacar"** ("Resaltar: …") y, en Personalizado, include/groupBy como directivas.
- **`auto-layout.ts`** — orientación: `AutoLayoutOptions.orientation`; mover `PAGE_W/H` + `PRINT_X/W/TOP/BOTTOM` a locales según orientación (landscape `842×595`, `PRINT_W=762`, `PRINT_BOTTOM=555`); `newPage()` usa `opts.orientation`. Resto fijo. Riesgo de overlap bajo.
- **Estilo → tema**: `Profesional #4f46e5` · `Corporativo #1d4ed8` · `Moderno #0d9488` (set `spec.primaryColor`/tema en build).

### 3. Frontend — designer (panel explicativo + regenerar)

- **`describeSpec(spec, columns)`** — util pura en `server/reports/layout/describe-spec.ts` que devuelve **estructura** (no prosa) para i18n:
  - `summary`: bloques generados (`[{type:'kpiRow',count:4}, {type:'chart',chartType:'bar',x,y}, {type:'table',groupBy,totals}, …]`).
  - `reasons`: códigos de racional determinista derivados del spec + tipos de columna (`'numeric-summary'`, `'date-trend'`, `'category-grouped'`, `'totals'`, `'detail-fields'`, `'formal-table'`), con campos referenciados.
  El endpoint la corre y devuelve `explain = { summary, reasons }`.
- **Handoff wizard → designer (v1: `sessionStorage`)**: el wizard guarda `{ payload, explain }` bajo `ga10-report-ai-proposal:<templateId>`; el designer lo lee al montar, muestra el panel y luego lo limpia. *(Futuro: persistir el contexto con la plantilla — fuera de v1.)*
- **`AiProposalDrawer`** en `DesignerWorkspace`: renderiza `explain` vía i18n (qué + por qué) + **Seguir editando** / **Regenerar**.
- **Regenerar**: re-POST `ai-generate-layout` con el `payload` guardado → `dispatch({ type: 'REPLACE_CANVAS', canvas })` + actualiza `explain`. (Rate-limit del endpoint: 3/60s.)

### 4. Persistencia + i18n

- **`wizard.types.ts`** — `WizardData.aiConfig` `{ goal?, highlight?, orientation?, include?{kpis,charts,totals}, groupBy?, style?: 'professional'|'corporate'|'modern' }`.
- **i18n** — claves nuevas en `reports.wizard.layout` (objetivos, "destacar"+chips, ⚙ opciones avanzadas, estilos, botones) y en el namespace del designer para el `AiProposalDrawer` (título, líneas de `summary` por tipo de bloque, líneas de `reasons` por código, "Seguir editando"/"Regenerar"). **× 7 idiomas**, traducciones reales (claves nuevas → el fallback JSON es el valor vivo).

### 5. Validación

- `tsc` sin errores nuevos (los ~97 actuales son pre-existentes de bullmq/ioredis, ajenos).
- Tests: `describeSpec` (varios specs) + smoke de `buildCanvasFromSpec` en **landscape** (no-overlap, `PRINT_W`).
- Manual: objetivo→generar→designer→panel; Auto y Personalizado; Regenerar; landscape real; "Lienzo en blanco" intacto.

---

## Archivos a tocar

| Archivo | Cambio |
|---|---|
| `…/wizard/WizardStepLayout.tsx` | Pantalla de configuración (objetivo+modo+destacar+avanzadas); 1 llamada IA; handoff |
| `…/wizard/wizard.types.ts` | `aiConfig` en `WizardData` |
| `…/api/reports/wizard/ai-generate-layout/route.ts` | `bodySchema` extendido; devolver `{ spec, canvas }`; refuerzo determinista; orientación/estilo |
| `…/server/ai/prompts/wizard-layout-generate.ts` | Objetivo de negocio + "destacar" + directivas avanzadas |
| `…/server/reports/layout/auto-layout.ts` | Orientación parametrizada |
| `…/server/reports/layout/describe-spec.ts` (o shared) | **Nuevo** — resumen legible del spec |
| `…/reports/designer/DesignerWorkspace.tsx` + `AiProposalDrawer.tsx` | **Nuevo panel** explicativo + Regenerar (lee handoff) |
| `apps/web/messages/{en,es,fr,pt,de,it,ar}.json` | Claves nuevas (wizard + drawer) |
| (tests) | `describeSpec` + smoke landscape |

## Fuera de alcance (v1)

- Wireframe esquemático (el canvas real es el preview).
- Endpoint `build-layout` separado (se mantiene la construcción dentro de `ai-generate-layout`).
- Persistir el contexto de generación con la plantilla (handoff vía `sessionStorage` en v1).
- Editor de bloques en el wizard, color picker fino, tamaños ≠ A4.

## Invariantes críticos

- **La IA solo decide la estructura (spec).** Wireframe/canvas/orientación/estilo = determinista.
- **Una sola llamada IA** por generación (Regenerar = otra llamada explícita del usuario).
- **"Lienzo en blanco" no cambia**; **stepper global sigue en 6 pasos**.
- Lenguaje orientado al **objetivo de negocio**; lo técnico vive en "Personalizado".
- Sin commit/push hasta autorización explícita.
