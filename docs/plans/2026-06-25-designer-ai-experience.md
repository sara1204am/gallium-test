# Plan — Rediseño de la experiencia IA en el Designer de reportes

**Fecha:** 2026-06-25
**Branch:** fix/reports
**Estado:** Propuesta evaluada + plan propio. No implementado.

> Evaluación del requerimiento "Rediseño de la Experiencia IA en el Designer" + plan de ejecución aterrizado en el código actual.

---

## Objetivo

Que el usuario entienda **qué hará la IA, qué cambió, por qué falló algo, qué detectó al importar, y si un cambio es local o global** — eliminando la sensación de comportamiento aleatorio. Mismo norte que la propuesta original.

---

## Estado actual (lo que YA existe — verificado en código)

| Capacidad | Estado real | Archivo |
|---|---|---|
| **Copilot por prompt** (caja + enviar) | Aplica **al instante** vía `REPLACE_CANVAS` (undoable con Ctrl+Z). Devuelve `applied` (n.º) + `skipped[{op,id,reason}]`. Muestra "aplicados/omitidos/nada cambió" (no falla en silencio). **No** muestra propuesta previa. | `copilot/CopilotCommandBox.tsx`, `api/reports/designer/copilot/route.ts` |
| **El endpoint del copilot** | **Ya computa el canvas resultante + el diff** (ops aplicadas y omitidas con razón) en el server; el cliente solo lo intercambia. | `route.ts`, `server/reports/copilot/canvas-ops.ts` |
| **Import PDF/imagen** | **YA tiene flujo de revisión**: analiza → `DocumentImportReviewPanel` (modal) con bloques detectados, borrar/cambiar tipo/refinar/preview, y **Crear/Aplicar/Cancelar**. NO genera automáticamente sin confirmar. | `copilot/useDocumentImport.ts`, `DocumentImportReviewPanel.tsx` |
| **Errores de import** | Banner dedicado con código + reintento. | `ImportErrorBanner.tsx` |
| **Resumen del wizard al abrir el designer** | Implementado hoy como **banner superior** (Qué generó / Por qué) con **solo botón cerrar** (decisión reciente del usuario: sin Regenerar/Seguir editando). | `designer/AiProposalDrawer.tsx` |
| **Historial de prompts** | Recientes en `localStorage` (no historial de "acciones aplicadas"). | `CopilotCommandBox.tsx` |

**Conclusión:** los Casos 3 (import con revisión) y 4 (resumen del wizard) están **mayormente hechos**. El gran hueco real es el **Caso 1 (preview antes de aplicar para prompts)** y la **clasificación de impacto + explicabilidad de fallos** (Caso 2).

---

## Evaluación de la propuesta

### Mejoras válidas a adoptar
1. **Preview antes de aplicar (Caso 1)** — el mayor salto de confianza. *Barato*: el endpoint ya devuelve el canvas resultante + diff; solo falta **no auto-aplicar** y mostrar una propuesta (qué hará + impacto) antes de confirmar.
2. **Explicabilidad de fallos (Caso 2)** — el endpoint ya da `skipped[].reason`; hoy solo se muestra el conteo. Falta **traducir las razones a mensajes claros** ("No encontré un gráfico para modificar").
3. **Clasificación de acción + impacto** (Editar/Agregar/Reorganizar/Regenerar) — derivable de los tipos de `op` que ya existen; habilita confirmación por impacto.
4. **Historial de acciones IA** de la sesión (no solo prompts) — útil para entender qué cambió.

### Contras / riesgos
1. **Gran refactor del "Asistente lateral"**: mover todo del topbar a un drawer choca con el layout ya denso (Componentes/Capas/Lienzo/Propiedades = 4 paneles). Alto esfuerzo y parcialmente **redundante** (el import ya es un modal de revisión; prompt+historial ya existen).
2. **Fatiga de confirmación**: pedir aprobación para *todo* resta agilidad. Hoy el flujo "aplica + Ctrl+Z" es muy rápido. → Mitigar con **gating por impacto** (local aplica directo + undo; medio/alto confirma).
3. **Supuestos ya resueltos en la propuesta**: "el PDF/imagen se genera automáticamente" **no es cierto** en el código actual (ya hay revisión). El plan no debe rehacer eso, solo pulirlo.
4. **Conflicto con decisión reciente**: la propuesta (Caso 4) pide botones *Seguir editando / Regenerar* en el resumen del wizard, pero el usuario acaba de pedir **solo cerrar**. → Respetamos lo reciente; "Regenerar" queda como opción futura opcional.
5. **Historial persistente / chat**: declarado fuera de alcance — bien; mantener historial **solo de sesión** en v1.

---

## Nuestro plan (por fases, de mayor valor/menor costo a mayor)

### Fase 1 — Preview + Explicabilidad + Impacto (núcleo, sin mover el layout) — ✅ IMPLEMENTADA (2026-06-25)
**Meta:** el prompt deja de aplicar a ciegas; muestra propuesta, impacto y razones de lo omitido.

> Implementado: `lib/reports/ai-impact.ts` (tipos + `computeImpact`), `canvas-ops.ts` emite `changes[]`, el route devuelve `{ changes, impact }`, `AiActionProposal.tsx` (panel qué hará/impacto/no se pudo) y gating en `CopilotCommandBox` (local aplica directo; parcial/medio/global confirman; `applied===0` explica el motivo). i18n ×7. Tests: `ai-impact`, `canvas-ops` (changes). Typecheck limpio.

- **Backend (`copilot/route.ts` + `canvas-ops.ts`)**: además de `applied`/`skipped`, devolver una **lista de cambios descriptibles**: por cada op aplicada `{ kind: 'edit'|'add'|'reorder'|'remove', target, elementType, summaryCode, fields? }`, y un **impacto agregado** `{ modified, added, removed, level: 'local'|'partial'|'medium'|'global' }`. (El server ya conoce las ops y el resultado; solo se enriquece la respuesta. No se aplica nada en server que ya no se aplique.)
- **Frontend (`CopilotCommandBox`)**: al recibir la respuesta, **no** llamar `onApply` directo. Mostrar un **panel de propuesta** (reutilizable, estilo del banner actual):
  - *La IA realizará:* lista de cambios (i18n por `summaryCode`).
  - *Impacto:* N modificados · N agregados · N eliminados.
  - *No se pudo:* razones de `skipped` traducidas.
  - Botones: **Aplicar cambios** (→ `REPLACE_CANVAS` con el canvas ya devuelto) · **Cancelar**.
  - **Gating por impacto:** `local` (1 cambio simple) puede aplicar directo con toast "Deshacer"; `partial/medium/global` exigen confirmación.
- **Explicabilidad de fallos**: mapa `reason → mensaje` i18n (p. ej. `no_target`, `no_numeric_columns`, `no_header`, `invalid_op`). Si `applied===0`, el panel explica el motivo, nunca "nada cambió" seco.
- **i18n** ×7: textos del panel de propuesta, `summaryCode`, razones de impacto/skip.

### Fase 2 — Asistente IA lateral (drawer) + historial de sesión — ✅ IMPLEMENTADA (2026-06-25)
**Meta:** consolidar prompt + propuesta + resultados + errores + historial en un panel lateral **conmutable** (no siempre abierto, para no robar espacio).

> Implementado: `AiAssistantDrawer.tsx` (panel derecho conmutable: prompt vertical, propuesta inline (Fase 1), errores, import de documentos reusado, **historial de acciones de sesión** en memoria). Toggle `pi-sparkles` en `DesignerToolbar` (grupo View, `aiAssistant`); `DesignerWorkspace` saca el copilot del topbar y monta el drawer como overlay del canvas. `CopilotCommandBox` retirado (su cobertura de import migró a `AiAssistantDrawer.test.tsx`). AGENTS.md actualizado. i18n ×7 (`assistantTitle`/`close`/`historyTitle`/`historyEmpty` + `toolbar.aiAssistant`). Typecheck limpio; 21 tests verdes.

> **Refinamiento UX (2026-06-25)** — más intuitivo según feedback:
> - **Modo explícito** (segmented): **Editar** vs **Importar documento**. En "Importar" la caja de texto se reemplaza por un **dropzone** con estado de carga prominente (spinner + "Analizando documento…/Convirtiendo…/Generando…") y un aviso de **cambio global** ("Importar reemplaza el diseño actual"), más un campo opcional de instrucciones. Resuelve el "cargando poco claro" y el "la caja de texto no sirve al importar".
> - **Alcance explícito** en Editar (segmented): **Toda la plantilla** vs **Elemento seleccionado (tipo)** (deshabilitado sin selección; auto-revierte si se pierde la selección), con nota del alcance. El backend lo **respeta**: el prompt recibe la directiva y el route **filtra deterministamente** las ops fuera del elemento (`out_of_scope`).
> - **Chips contextuales** tipo wizard que rellenan el prompt: page-level (mejorar/espaciar/formal/reorganizar) y por tipo de elemento (texto: más grande/negrita/centrar/color; tabla: totales/agrupar/resaltar; gráfico: barras/líneas/color; genérico). Da parámetros guiados en vez de texto libre a ciegas.
> - i18n ×7 (~32 claves nuevas: modos, alcance, estados de carga, dropzone, chips, `skipOutOfScope`). 23 tests verdes.

- Nuevo `AiAssistantDrawer` (toggle desde un botón en la toolbar; abre a la derecha sobre el lienzo, como el preview actual).
- Mueve la entrada del copilot, el panel de propuesta (Fase 1), los errores y un **historial de acciones de la sesión** (en memoria: prompt → cambios → resultado).
- El topbar `CopilotCommandBox` se reduce a un disparador del drawer (o se mantiene como acceso rápido). El import (modal) se reusa tal cual.

### Fase 3 — Pulido de import + reconciliación del wizard (opcional) — ✅ IMPLEMENTADA (2026-06-25)
- **Import**: añadir **nivel de confianza** y un resumen de detección más explícito en `DocumentImportReviewPanel` (los datos ya están; es presentación). → Hecho: banner "Detectado:" con conteo por tipo de bloque + **Confianza global** (Alta/Media/Baja, color-coded) derivada del promedio de confianzas. i18n ×7.
- **Wizard banner**: mantener **solo cerrar** (decisión vigente). → Sin cambios (se respeta la decisión; "Regenerar" queda como opción futura si el usuario lo pide).

---

## Clasificación de acciones e impacto (regla de gating)

| Tipo | Ejemplos | Impacto | Confirmación |
|---|---|---|---|
| Editar elemento | tamaño, texto, color, posición | local | No (aplica + Deshacer) |
| Agregar elemento | KPI, tabla, gráfico, texto, imagen | parcial | Sí (propuesta) |
| Reorganizar layout | mover/optimizar/reordenar | medio | Sí (propuesta) |
| Regenerar | nuevo dashboard / cambio total | global | Sí (explícita) |

El **nivel** se calcula en el server desde las ops (n.º y tipo de cambios) y viaja en la respuesta.

---

## Diseño técnico (touch points)

| Archivo | Cambio |
|---|---|
| `server/reports/copilot/canvas-ops.ts` | Que `applyCanvasOps` devuelva, además de counts, la **lista de cambios descriptibles** + nivel de impacto |
| `api/reports/designer/copilot/route.ts` | Incluir `changes` + `impact` en la respuesta |
| `server/ai/prompts/reports-copilot.ts` | (si hace falta) reforzar que las ops sean explicables |
| `copilot/CopilotCommandBox.tsx` | No auto-aplicar → mostrar propuesta; gating por impacto |
| `copilot/AiActionProposal.tsx` (**nuevo**) | Panel "La IA realizará / Impacto / No se pudo" + Aplicar/Cancelar |
| `lib/reports/ai-impact.ts` (**nuevo**) | Tipos compartidos `AiChange`/`AiImpact` (cliente-safe) + mapa de mensajes |
| `designer/AiAssistantDrawer.tsx` (**nuevo, Fase 2**) | Drawer lateral conmutable + historial de sesión |
| `messages/*.json` ×7 | Claves del panel, summaryCodes, razones |

---

## Fuera de alcance (v1)
- Chat conversacional completo, voz, versionado de prompts, entrenamiento propio, comparación visual entre versiones (igual que la propuesta).
- Persistencia server-side del historial de acciones (solo memoria de sesión).

## Riesgos y mitigaciones
- **Fatiga de confirmación** → gating por impacto (local no confirma).
- **Esfuerzo del drawer (Fase 2)** → entregable independiente; Fase 1 ya da el 80% del valor sin tocar el layout.
- **Descripción de ops poco clara** → catálogo cerrado de `summaryCode` mapeado a i18n (no texto libre de la IA).

## Decisiones que respetamos
- El **resumen del wizard** queda como **banner superior con solo cerrar** (no se reintroducen Regenerar/Seguir editando salvo pedido explícito).
- El **import** ya tiene revisión previa; se **pule**, no se rehace.
- Sin commit/push hasta autorización.
