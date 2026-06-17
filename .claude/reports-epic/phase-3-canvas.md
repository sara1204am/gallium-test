<!-- [RPT-EPIC] TAG: reports-module-rebuild | PHASE 3 — Editor Canvas -->

# Fase 3 — Editor Visual Canvas

> **Riesgo:** 🔴 ALTO — UI más compleja del módulo. Muchos tipos de elementos, dnd-kit, undo/redo.
> **Skill:** `/rpt-3-canvas`
> **Prerequisito:** Fase 2 completada. Los tipos `CanvasState` y `CanvasElement` están en `packages/shared/src/types/reports.ts`.
> **Modelo recomendado:** Opus (UI compleja con estado derivado y muchos edge cases).
> **Gate de salida:** El editor guarda y carga un `canvasJson`. Undo/redo funciona. Live preview con datos mock.

> ⚠️ **Usar conversaciones separadas por sub-agente.** Esta fase es la más grande en líneas de código.

---

## Sub-agentes de esta fase

| Sub-agente | Responsabilidad | Output principal |
|------------|----------------|-----------------|
| `rpt-sub-canvas-core` | dnd-kit + CanvasState useReducer + undo/redo | `useReportCanvas.ts` (hook principal) |
| `rpt-sub-canvas-elements` | 10 tipos de elemento + render preview | `components/reports/designer/elements/` |
| `rpt-sub-canvas-ui` | Toolbar + Properties panel + Layers | `DesignerWorkspace.tsx` + panels |

---

## Contenido extraído del brief

### §6.1 — Estructura del estado del canvas

```typescript
// packages/shared/src/types/reports.ts — ya existe tras Fase 1

interface CanvasState {
  pages: CanvasPage[];
  pageSize: "A4" | "Letter" | "Legal" | { width: number; height: number };
  orientation: "portrait" | "landscape";
  margins: { top: number; right: number; bottom: number; left: number };
  theme?: {
    primaryColor: string;
    fontFamily: string;
    logoUrl?: string;
  };
}

interface CanvasPage {
  id: string;
  elements: CanvasElement[];
}

interface CanvasElement {
  id: string;
  type: ElementType;       // "text" | "image" | "table" | "chart" | "qr" | ...
  x: number;              // Posición en puntos (pt)
  y: number;
  width: number;
  height: number;
  locked: boolean;
  visible: boolean;
  conditionalExpr?: string; // "{{activo}} === true"
  binding?: string;         // "persona.nombre"
  formula?: string;         // "SUM(pagos.monto)"
  style: ElementStyle;
  props: Record<string, unknown>;
}
```

### §6.2 — Tipos de elementos del canvas

| Tipo | Props clave | Notas de implementación |
|---|---|---|
| `text` | content, fontSize, fontWeight, align, color, lineHeight | Interpolación `"Hola {{nombre}}"` |
| `table` | columns[], dataBinding, groupBy, showTotals, alternateRows | columns: campo, header, width, format |
| `chart` | chartType, dataBinding, xField, yField, colorField | chart.js (NO recharts) |
| `qr` | value, size, errorCorrection | value = `"{{verifyUrl}}/{{reportHash}}"` |
| `signature` | signerName, signerRole, showDate, showCert | Área reservada, PKI la completa al firmar |
| `page-number` | format, prefix, suffix | `"Pág. {{page}} de {{totalPages}}"` |
| `image` | src, fit, alt | src: URL dinámica o base64 |
| `barcode` | value, format, showText | Code128, EAN-13, Code39 |
| `subreport` | templateId, params, renderMode | Solo backend engine |
| `conditional` | condition, children[] | Muestra/oculta hijos según expresión |

### §6.3 — Undo/Redo

```typescript
// Patrón useReducer — stack de snapshots del canvasJson completo
const MAX_HISTORY = 50;

interface HistoryState {
  past: CanvasState[];
  present: CanvasState;
  future: CanvasState[];
}

// Ctrl+Z → pop past[], push present a future[]
// Ctrl+Y → pop future[], push present a past[]
// Si past.length > MAX_HISTORY → shift() del más antiguo
// Cada acción que modifica canvas hace push a past[]
```

### §17 — Data Lineage

Vista derivada del `canvasJson`. Al seleccionar un elemento, el panel de lineage recorre:
```
binding → datasource → config del datasource
formula aplicada → tipo de transformación
formato final → cómo se muestra
```

Ejemplo visual:
```
nombre_completo
  → DS-1 (REST: /beneficiarios/{{id}})
  → CONCAT(nombre, " ", apellido)
  → UPPER_FIRST
  → Texto plano
```

No requiere infraestructura adicional. Es un componente puro que lee el `canvasJson`.

### §18 — Live Preview

**Modo mock (automático):** datos de ejemplo configurados en cada datasource. Se actualiza en tiempo real con cada cambio. Sin llamadas API.

**Modo real (manual):** usuario configura parámetros → "Actualizar preview" → resuelve datasources reales. NO se actualiza automáticamente.

**Highlight del elemento seleccionado:** borde amarillo en el preview sobre el elemento actualmente seleccionado en el canvas.

### §25 — Convenciones UI (crítico — no romper el sistema de estilos)

- **PrimeReact:** `Splitter/SplitterPanel` para layout del editor (3 paneles: palette | canvas | properties).
- **No usar** `recharts`, `lucide`, ni librerías de iconos distintas a PrimeIcons (`pi pi-*`).
- **Tailwind v4** solo para layout: `flex`, `grid`, spacing. Sin `!important`.
- **Tokens de color:** `var(--color-primary)`, `var(--color-surface)`, `var(--color-border)` — NO hardcodear colores.
- **Dark mode:** las variantes `dark:` de Tailwind son automáticas con `data-mode="dark"`.
- **Componentes UI permitidos en el editor:**
  - `Splitter/SplitterPanel` — layout principal del editor
  - `OverlayPanel` — menú contextual de elemento
  - `Sidebar` — layers panel
  - `TabView` — panels de propiedades con tabs
  - `InputText/Number` — propiedades numéricas
  - `Dropdown` — selección de tipo, alineación, etc.
  - `ColorPicker` de PrimeReact (si existe) o input type color con estilos del repo
  - `Button` — acciones del toolbar

---

## Estructura de archivos

```
apps/web/src/components/reports/designer/
  DesignerWorkspace.tsx           ← Shell con Splitter (palette | canvas | properties)
  useDesignerState.ts             ← Adapts useReportCanvas para el componente
  canvas/
    ReportCanvas.tsx              ← Área principal con @dnd-kit DndContext
    CanvasPage.tsx                ← Una página A4 con sus elementos
    CanvasElementHost.tsx         ← Wrapper draggable/seleccionable por elemento
    CanvasRuler.tsx               ← Reglas de posición (px/pt)
    GridOverlay.tsx               ← Grid de snap
  elements/
    TextElement.tsx               ← Preview modo diseño
    TableElement.tsx
    ChartElement.tsx              ← chart.js en preview
    QrElement.tsx
    SignatureElement.tsx
    PageNumberElement.tsx
    ImageElement.tsx
    BarcodeElement.tsx
    SubreportElement.tsx
    ConditionalElement.tsx
    index.ts                      ← Mapa tipo → componente
  palette/
    ElementPalette.tsx            ← Listado de tipos arrastrables
    ElementPaletteItem.tsx
  properties/
    PropertiesPanel.tsx           ← Tab container por sección
    tabs/
      PositionTab.tsx             ← x, y, width, height, locked, visible
      StyleTab.tsx                ← colors, fonts, borders
      DataTab.tsx                 ← binding, formula, conditional
      ElementTab.tsx              ← Props específicas del tipo
  layers/
    LayersPanel.tsx               ← árbol de elementos con reorder
    LayerItem.tsx
  toolbar/
    DesignerToolbar.tsx           ← Save, undo, redo, zoom, page controls
    PageControls.tsx              ← Agregar/eliminar/reordenar páginas
  lineage/
    DataLineagePanel.tsx          ← Vista derivada del canvas para elemento seleccionado
  preview/
    LivePreviewPanel.tsx          ← @react-pdf preview con highlight
    PreviewControls.tsx           ← Modo mock vs real, parámetros

apps/web/src/hooks/
  useReportCanvas.ts              ← useReducer con HistoryState + acciones del canvas

apps/web/src/app/(dashboard)/reports/designer/[id]/
  page.tsx                        ← Server component: carga template, renderiza DesignerWorkspace
  _components/
    DesignerShell.tsx             ← Client wrapper
```

---

## Pasos de ejecución

### Sub-agente 1: Canvas core (useReportCanvas)

```
Prompt:
"Implementá el hook useReportCanvas en apps/web/src/hooks/useReportCanvas.ts.
Usa useReducer con HistoryState: { past: CanvasState[], present: CanvasState, future: CanvasState[] }.
MAX_HISTORY = 50. Acciones: ADD_ELEMENT, UPDATE_ELEMENT, DELETE_ELEMENT, MOVE_ELEMENT,
RESIZE_ELEMENT, SELECT_ELEMENT, UNDO, REDO, SET_PAGE_SIZE, SET_ORIENTATION, SET_MARGINS.
Cada acción que modifica canvas hace push a past[]. Undo: pop past, push present a future.
Redo: pop future, push present a past. TypeScript estricto. Tests unitarios para undo/redo."
```

### Sub-agente 2: Canvas + dnd-kit

```
Prompt:
"Implementá el canvas de drag & drop con @dnd-kit en apps/web/src/components/reports/designer/canvas/.
ReportCanvas.tsx envuelve en DndContext. CanvasElementHost.tsx usa useDraggable y tiene 8 handles
de resize (corners + midpoints). El canvas tiene un grid de snap (16pt por defecto).
Los elementos se posicionan en pts absolutos (x, y, width, height). Al drop se llama
dispatch(MOVE_ELEMENT). Al resize se llama dispatch(RESIZE_ELEMENT). TypeScript estricto."
```

### Sub-agente 3: Tipos de elementos (10 componentes)

```
Prompt:
"Implementá los 10 componentes de elemento para el canvas del diseñador en
apps/web/src/components/reports/designer/elements/.
Cada componente recibe CanvasElement y renderiza la vista del modo diseño (no PDF).
Usa PrimeReact y Tailwind v4. No usar recharts — los charts usan chart.js.
Implementar: TextElement (con interpolación visual de {{campo}}), TableElement (grid con headers),
ChartElement (chart.js con datos mock), QrElement (placeholder visual), SignatureElement
(área con nombre/rol), PageNumberElement, ImageElement, BarcodeElement, SubreportElement
(placeholder con templateId), ConditionalElement (children con overlay de condición)."
```

### Sub-agente 4: Properties panel + toolbar + layers

```
Prompt:
"Implementá el panel de propiedades en apps/web/src/components/reports/designer/properties/.
TabView con 4 tabs: Posición (x,y,w,h,locked,visible), Estilo (colores, fuentes, bordes),
Datos (binding picker, formula, conditionalExpr), Elemento (props específicas del tipo).
Implementá también la toolbar (DesignerToolbar.tsx) con: Save, Undo, Redo, Zoom in/out,
Add Page, Delete Page. Y el panel de capas (LayersPanel.tsx) como lista reordenable.
Componentes PrimeReact: TabView, InputText, InputNumber, Dropdown, Button, Sidebar."
```

### Sub-agente 5: Live preview + Data Lineage

```
Prompt:
"Implementá el live preview en apps/web/src/components/reports/designer/preview/LivePreviewPanel.tsx.
Dos modos: mock (datos de ejemplo de los datasources del template) y real (llama a resolve-datasources).
El elemento seleccionado en el canvas se resalta con borde amarillo en el preview.
Implementá también DataLineagePanel.tsx que para el elemento seleccionado muestra:
binding → datasource → config, formula → transformación → formato final.
No requiere API adicional, deriva del canvasJson del estado actual."
```

### Página del diseñador

```
apps/web/src/app/(dashboard)/reports/designer/[id]/page.tsx:
- Server component: carga ReportTemplate de Prisma por id
- Renderiza DesignerWorkspace con el canvasJson inicial
- Guard de permisos: enforceForUser('report:*', 'write')
- Usa generateMetadata para el título
```

---

## Reglas críticas

- `react-patterns.md`: no `useState` para el canvas — todo vía `useReducer` (`useReportCanvas`)
- `i18n.md`: todos los textos del UI vía `useTranslations('reports.designer')`
- `auth-acl.md`: guard `report:* write` en la página del diseñador
- NO usar librerías de gráficos distintas a `chart.js` (ya instalado)
- NO importar de `src/server/` desde componentes del diseñador

---

## Gate de salida

```bash
# Tests del hook
pnpm test -- apps/web/src/hooks/useReportCanvas.test.ts

# Typecheck
pnpm typecheck

# Verificación manual:
# 1. Abrir /reports/designer/[id] con un template existente
# 2. Arrastrar un elemento TextElement al canvas
# 3. Mover, redimensionar, editar propiedades
# 4. Ctrl+Z (undo) → el elemento vuelve a la posición anterior
# 5. Ctrl+Y (redo) → el elemento vuelve
# 6. Guardar → el canvasJson persiste en DB
# 7. Recargar → el canvas restaura el estado
```
