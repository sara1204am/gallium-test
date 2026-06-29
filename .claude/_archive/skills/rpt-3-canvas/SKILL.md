---
description: "[RPT-EPIC] Editor visual canvas nivel Figma/Tableau: dnd-kit, 10 tipos de elementos, undo/redo, live preview, data lineage, smart guides, rulers, zoom, multi-selección, keyboard shortcuts. Usa Opus. Lee .claude/reports-epic/phase-3-canvas.md."
epic: reports-module-rebuild
---

# [RPT-EPIC] rpt-3-canvas — Editor Visual Canvas

> **BORRAR este archivo cuando termine la épica.**
> **Plan detallado:** `.claude/reports-epic/phase-3-canvas.md`
> **Modelo recomendado:** Opus (UI más compleja del módulo)
> **Usar conversaciones separadas por sub-agente**

## Inputs

- Fase 2 completada (tipos CanvasState disponibles en packages/shared).

## Sub-agentes (ejecutar en conversaciones separadas)

### Sub-agente A: useReportCanvas (hook de estado)
```
Prompt:
"Implementá useReportCanvas en apps/web/src/hooks/useReportCanvas.ts.
useReducer con HistoryState: { past: CanvasState[], present: CanvasState, future: CanvasState[] }.
MAX_HISTORY=50.

Acciones base: ADD_ELEMENT, UPDATE_ELEMENT, DELETE_ELEMENT, MOVE_ELEMENT,
RESIZE_ELEMENT, SELECT_ELEMENT, UNDO, REDO, SET_PAGE_SIZE, SET_ORIENTATION.

Acciones adicionales requeridas:
- DUPLICATE_ELEMENT: copia el elemento seleccionado con offset de 16pt en X e Y
- GROUP_ELEMENTS / UNGROUP_ELEMENTS: agrupa ids seleccionados en un contenedor lógico
- LOCK_ELEMENT / UNLOCK_ELEMENT: el elemento bloqueado ignora drag/resize en el canvas
- CHANGE_Z_ORDER: payload 'bring-forward' | 'send-backward' | 'bring-to-front' | 'send-to-back'
- SET_GRID_CONFIG: { size: number, visible: boolean, snap: boolean }
- SET_RULER_CONFIG: { visible: boolean, unit: 'pt' | 'mm' | 'cm' | 'in' }
- ALIGN_ELEMENTS: 'left' | 'right' | 'top' | 'bottom' | 'center-h' | 'center-v'
  (alinea todos los elementos seleccionados respecto al bounding box de la selección)
- DISTRIBUTE_ELEMENTS: 'horizontal' | 'vertical'
  (distribuye equitativamente el espacio entre los elementos seleccionados)
- COPY_SELECTION: copia la selección actual al clipboard interno (no navigator.clipboard)
- PASTE_ELEMENTS: pega el clipboard con offset de 16pt si se pega en la misma página
- SET_SELECTION: acepta array de ids para multi-selección
- SET_BOUNDING_BOX_SELECTION: selección rectangular, calcula qué elementos intersectan

El estado derivado (useMemo) debe exponer:
- selectedElements: CanvasElement[] (del present.pages[currentPage].elements)
- selectionBoundingBox: { x, y, w, h } | null
- canUndo, canRedo: boolean
- currentGridConfig, currentRulerConfig

Tests unitarios con vitest para: undo/redo, duplicate, align, z-order, group/ungroup.
TypeScript estricto. Leer .claude/reports-epic/phase-3-canvas.md §6.3 para el patrón exacto."
```

### Sub-agente B: Canvas + dnd-kit
```
Prompt:
"Implementá el canvas drag & drop con @dnd-kit en components/reports/designer/canvas/.

Estructura de archivos:
- ReportCanvas.tsx: DndContext root, manejo de onDragEnd y onDragMove
- CanvasElementHost.tsx: useDraggable + 8 handles de resize con useSensor
- CanvasRuler.tsx: reglas horizontales y verticales con marcas en la unidad configurada (pt/mm/cm/in)
- CanvasGrid.tsx: grid visual renderizado con SVG o canvas 2D
- SmartGuides.tsx: líneas de alineación inteligentes (fade-in 80ms, fade-out 80ms)
- CanvasMinimap.tsx: minimap en esquina inferior derecha para canvas multi-página
- PositionTooltip.tsx: tooltip flotante 'X: 48pt Y: 32pt W: 200pt H: 60pt' durante drag/resize
- PageTabs.tsx: tabs en la parte inferior con nombre editable, reordenable con drag, duplicable, eliminable

Requerimientos del canvas:
- Grid de snap configurable (default 16pt). Snap desactivable desde toolbar.
- Posicionamiento absoluto en pts. Conversión consistente: 1pt = 1.333px a 96dpi base.
  Toda coordenada almacenada en pt, renderizada en px.
- Zoom: rueda del ratón + Ctrl+scroll + botones. Rango 25%–400%.
  'Ajustar a página' centra el canvas y calcula el zoom para que la página quepa.
  'Ajustar a ancho' calcula el zoom para el ancho disponible.
- Pan: Space + drag para desplazar el canvas (igual que Figma). Cursor cambia a grab.
- Smart guides: al hacer drag/resize, detectar alineación con borde/centro de otros elementos.
  Mostrar líneas de 1px color var(--color-text-info). Calcular solo contra elementos visibles no bloqueados.
- Margen de página visible: área imprimible con fondo blanco, área exterior con fondo var(--color-surface-secondary).
- Indicadores de overflow: borde rojo 2px en elementos cuyo bounding box excede el área imprimible.
- Multi-página: PageTabs en la parte inferior. Página activa se destaca. Drag para reordenar.
- El canvas root tiene role='application' aria-label='Editor de reportes' para accesibilidad.

Leer .claude/reports-epic/phase-3-canvas.md para contexto completo."
```

### Sub-agente C: 10 tipos de elementos
```
Prompt:
"Implementá los 10 componentes de elemento en components/reports/designer/elements/.
Tipos: text, table, chart (chart.js), qr, signature, page-number, image, barcode, subreport, conditional.
PrimeReact + Tailwind v4. Sin recharts. Leer .claude/reports-epic/phase-3-canvas.md §6.2.

Cada tipo de elemento debe incluir:
- Handles de selección con calidad visual: 8 puntos blancos (8×8px) con borde var(--color-border-primary),
  border-radius 2px. Fade-in 100ms al seleccionar.
- Indicador de tipo en la esquina superior izquierda del handle: ícono PrimeIcon pequeño (12px).
- Estado 'locked': overlay de candado (pi pi-lock) semitransparente, el elemento no responde a drag ni resize.
- Usá React.memo en cada componente para evitar re-renders en cadena al mover otro elemento.

text:
- Doble clic activa inline editing con contentEditable dentro del canvas (NO abrir modal).
- Soporte rich text básico: bold, italic, underline, color, font-size, font-family.
  Mini-toolbar flotante aparece sobre el texto seleccionado (al estilo Notion/Figma).
- Placeholder visual cuando el campo está vacío y el datasource no retorna datos.
- Interpolación de variables {{nombre}} resaltada con fondo suave en modo edición.

table:
- Column resizing arrastrando el separador entre columnas en el preview.
- Alternating row colors configurable desde Properties Panel.
- Header fijo visual (sticky en el preview).
- Fila de totales/subtotales configurable.
- Si los datos exceden la altura definida: indicador visual de 'datos truncados'.

chart (chart.js):
- Tipos: Bar, Line, Pie, Doughnut, Area (Line con fill), Radar, Scatter.
- Preview en tiempo real con datos mock mientras se configura en el Properties Panel.
- Leyenda: posición configurable (top/bottom/left/right), toggle de visibilidad.
- Paleta de colores por defecto alineada con var(--color-*) de la app.
- NO usar recharts ni Victory ni cualquier otra librería de charts.

qr:
- Preview instantáneo del QR con el valor configurado (usar librería qrcode).
- Nivel de corrección de error configurable: L/M/Q/H.
- Tamaño de módulo auto-calculado para llenar el elemento.

signature:
- Visual de 'área de firma': línea base sólida, nombre del firmante debajo.
- Estado pendiente: línea punteada + texto 'Firma pendiente'.
- Estado firmado: mostrar nombre del certificado y fecha de firma (datos del SignatureAuditLog).

image:
- Drag & drop de imagen desde el sistema de archivos al área del elemento.
- También acepta URL pública.
- Fit modes: contain, cover, fill, none — preview inmediato.
- Placeholder de imagen con ícono pi pi-image cuando no hay src configurado.

barcode:
- Tipos: CODE128, EAN-13, EAN-8, UPC-A, CODE39.
- Preview en tiempo real con la librería bwip-js o jsbarcode.
- Mostrar el valor textual debajo del código si showText=true.

subreport:
- Solo disponible con backend engine — mostrar badge de advertencia si el engine es frontend.
- Preview: placeholder con nombre del template vinculado y ícono pi pi-file.

conditional:
- Editor de condición visual inline: selector de campo + operador (=, !=, >, <, contiene) + valor.
- Preview del estado true/false togglable desde el Properties Panel.
- En el canvas mostrar overlay semitransparente cuando la condición evalúa a false en el mock."
```

### Sub-agente D: Properties Panel + Toolbar + Layers
```
Prompt:
"Implementá el DesignerWorkspace.tsx con Splitter de PrimeReact (3 paneles).
Panel izquierdo (Layers): 220px fijo, mín 180px.
Panel central (Canvas): flex-1, overflow auto.
Panel derecho (Properties): 280px fijo, mín 180px.
La toolbar tiene altura fija de 48px y no colapsa en ningún breakpoint.

Leer .claude/reports-epic/phase-3-canvas.md para la estructura general.

TOOLBAR (nivel Tableau/DevExpress) — grupos de acciones separados por Divider:

Grupo 'Elemento': Añadir elemento (Dropdown con los 10 tipos), Eliminar elemento seleccionado.
Grupo 'Disposición': Alinear izquierda, centro-H, derecha, arriba, centro-V, abajo
  (botones activos solo con multi-selección ≥2 elementos).
Grupo 'Distribución': Distribuir horizontal, distribuir vertical
  (activos solo con multi-selección ≥3 elementos).
Grupo 'Orden Z': Traer al frente, enviar al fondo, subir capa, bajar capa.
Grupo 'Página': Añadir página, Duplicar página, Eliminar página (con confirmDialog),
  Selector de tamaño (A4/A3/Letter/Legal/Custom), Toggle orientación portrait/landscape.
Grupo 'Vista': Zoom in (+), Zoom out (-), input numérico de zoom (editable, con %),
  Fit to page, Fit to width, Toggle reglas, Toggle grid, Toggle smart guides, Toggle snap.
Grupo 'Historial': Undo con badge del nº de pasos disponibles, Redo ídem.

Indicadores en la toolbar:
- Breadcrumb: [Nombre del template] / [Versión] — texto truncado con Tooltip.
- Indicador de estado: dot de color + texto 'Guardado' (verde) / 'Sin guardar' (amarillo) / 'Guardando...' (spinner).
- Botón 'Vista previa' prominente (outlined primary).
- Botón 'Publicar' (solo visible para roles con permiso report:template:publish según Casbin).

Tooltip en cada botón con el atajo de teclado correspondiente.
Usar PrimeIcons (pi pi-*) para todos los íconos.

PROPERTIES PANEL — TabView con 4 tabs:

Tab 'Posición':
- Inputs X, Y, W, H en la unidad configurada (pt/mm/cm/in).
- Lock aspect ratio: ícono de candado entre W y H. Cuando está activo, cambiar uno recalcula el otro.
- Rotación: input numérico 0–360° + dial visual circular.
- Anclaje (anchor): grid de 9 puntos clickeables que define el origen del transform.

Tab 'Estilo':
- Color de fondo: ColorPicker con swatches de la paleta de la app + input hex/rgba.
- Borde: grosor (InputNumber), estilo (Dropdown: solid/dashed/dotted/none), color (ColorPicker), radio de esquina (4 valores independientes o linked).
- Opacidad: Slider 0–100 + InputNumber.
- Sombra: Toggle + inputs offset X, offset Y, blur, color.
- Padding: 4 valores con toggle 'linked' (como en Figma).

Tab 'Datos':
- Selector de datasource (Dropdown).
- Campo de binding (Autocomplete con los campos del datasource seleccionado).
- Campo formula (InputTextarea con sintaxis destacada).
- Expresión condicional (InputText).

Tab 'Elemento':
- Campos específicos del tipo de elemento seleccionado.
- Si no hay elemento seleccionado: placeholder 'Seleccioná un elemento'.

LAYERS PANEL:
- Lista de elementos del canvas (página activa).
- Cada row: [ícono tipo] [nombre editable con doble clic inline] [pi pi-eye toggle] [pi pi-lock toggle].
- Drag para reordenar con OrderList de PrimeReact o dnd-kit.
- Preview de la nueva posición durante el drag (ghost row).
- Grupos colapsables con chevron cuando se usan GROUP_ELEMENTS.
- Hover en un layer → resalta el elemento en el canvas (outline amarillo).
- Hover en un elemento del canvas → resalta el row en el layers panel.
- Elemento seleccionado en el canvas → row resaltado con background activo."
```

### Sub-agente E: Live Preview + Data Lineage
```
Prompt:
"Implementá LivePreviewPanel.tsx y DataLineagePanel.tsx.
Leer .claude/reports-epic/phase-3-canvas.md §17 y §18.

LivePreviewPanel:
- Modo 'mock': genera datos ficticios respetando el tipo del campo del datasource
  (fechas → Date válida, números → número aleatorio en rango, texto → Lorem ipsum parcial).
  Los datos mock se generan a partir de la definición del datasource en el canvasJson.
- Modo 'real': parámetros del template editables inline en el panel.
  Botón 'Actualizar' dispara la generación del preview via /api/reports/generate con output='preview'.
- Zoom independiente del canvas editor (slider o input numérico, rango 25%–200%).
- Toggle 'Vista A4' (página completa) / 'Compacta' (thumbnail de 200px de ancho).
- Highlight del elemento seleccionado en el canvas: overlay de borde amarillo 2px
  sobre el elemento correspondiente en el preview (sincronizado con selection del useReportCanvas).
- Indicador 'datos faltantes': borde naranja en el elemento del preview si el datasource
  no retorna datos para ese campo en modo mock.
- Botón 'Abrir en nueva pestaña': abre el PDF/preview full en una tab nueva del browser.
- useEffect con comparación de hash del JSON para evitar re-renders innecesarios.
  El preview solo se recalcula cuando canvasJson realmente cambia.

DataLineagePanel:
- Vista de grafo usando una librería ligera (dagre-d3 o @xyflow/react).
  Nodos = datasources del template. Edges = elementos del canvas que consumen ese datasource.
  Layout automático top-down o left-right.
- Highlight bidireccional:
  Seleccionar un elemento en el canvas → resalta su nodo datasource en el grafo.
  Hacer clic en un nodo datasource → resalta con overlay de color todos los elementos
  del canvas que lo consumen (usa dispatchCanvas SET_SELECTION internamente).
- Indicador de salud del datasource: badge de color en cada nodo
  (verde = última ejecución con datos, amarillo = datos vacíos, rojo = error o timeout).
  La salud se deriva del estado en memoria del modo real; en modo mock siempre es verde.
- Sin API adicional: todo derivado del canvasJson en memoria del useReportCanvas.
- Panel con header colapsable para ganar espacio vertical."
```

### Sub-agente F: Experiencia de usuario global (nuevo)
```
Prompt:
"Implementá la capa de pulido UX del editor de reportes.
Esta es la diferencia entre un editor funcional y uno competitivo.

Archivo principal: apps/web/src/hooks/useReportKeyboard.ts
Archivo secundario: apps/web/src/components/reports/designer/KeyboardShortcutsModal.tsx
Archivo secundario: apps/web/src/components/reports/designer/DesignerOnboarding.tsx

KEYBOARD SHORTCUTS (useReportKeyboard.ts):
Hook que recibe dispatch de useReportCanvas y conecta estos atajos
cuando el canvas tiene foco (document-level listener con cleanup en unmount):

  Ctrl+Z / Ctrl+Y          → UNDO / REDO
  Ctrl+C / Ctrl+X          → COPY_SELECTION / cortar (COPY + DELETE)
  Ctrl+V                   → PASTE_ELEMENTS
  Ctrl+D                   → DUPLICATE_ELEMENT
  Delete / Backspace       → DELETE_ELEMENT (solo si no está en modo inline-edit)
  Ctrl+A                   → SET_SELECTION con todos los ids de la página activa
  Ctrl+G / Ctrl+Shift+G    → GROUP_ELEMENTS / UNGROUP_ELEMENTS
  Ctrl+L                   → LOCK_ELEMENT / UNLOCK_ELEMENT (toggle)
  Escape                   → SET_SELECTION([]) y salir de inline-edit si activo
  ArrowUp/Down/Left/Right  → MOVE_ELEMENT ±1pt (con Shift: ±10pt)
  Ctrl+S                   → guardar (disparar la misma función que el botón Save)
  Ctrl+P                   → abrir LivePreview
  Ctrl++ / Ctrl+-          → zoom in / zoom out del canvas
  Ctrl+0                   → fit-to-page
  Ctrl+1                   → zoom al 100%
  ?                        → abrir KeyboardShortcutsModal

KEYBOARD SHORTCUTS MODAL (KeyboardShortcutsModal.tsx):
- Dialog de PrimeReact con tabla de atajos organizada en secciones.
- Se abre con '?' y con el botón '?' en la toolbar.
- Columnas: Acción | Atajo (con kbd HTML para los keys).

TRANSICIONES Y ANIMACIONES:
Usar CSS transitions (no framer-motion, no GSAP) para:
- Handles de resize: opacity 0→1, transition 100ms ease-in al seleccionar.
- Smart guides: opacity 0→1→0, transition 80ms ease-out al aparecer/desaparecer.
- Properties Panel: slide-in desde la derecha (translateX 280px→0) solo la primera vez
  que se selecciona un elemento en la sesión. Usar una ref para no repetirlo.
- Tooltip de coordenadas: opacity 1→0, transition 500ms ease-out, disparado 500ms
  después de soltar el drag (usar setTimeout limpiado en unmount).

Implementar las transiciones como clases CSS en un archivo
components/reports/designer/canvas/canvas-animations.css
importado en ReportCanvas.tsx.

FEEDBACK DE ESTADO (usar PrimeReact Toast, ref desde DesignerWorkspace):
- Guardado exitoso: severity='success', detail='Cambios guardados', life=2000.
- Error al guardar: severity='error', detail=mensaje del error, sticky=true.
- Publicado: severity='success', detail='Plantilla publicada', life=3000.
- Nueva versión creada: severity='info', detail='Versión X guardada', life=3000.
- Confirmar antes de: eliminar página (ConfirmDialog), cerrar con cambios sin guardar
  (beforeunload event + ConfirmDialog para navegación SPA), revertir versión.

ONBOARDING (DesignerOnboarding.tsx):
- Overlay con 3 pasos superpuestos al canvas (Paso 1: spotlight en la toolbar de elementos,
  Paso 2: spotlight en el canvas, Paso 3: spotlight en el panel de propiedades).
- Botones: 'Siguiente', 'Omitir'. En el paso 3: 'Comenzar'.
- Se muestra solo si localStorage.getItem('report-designer-onboarded') !== 'true'.
- Al completar o omitir: localStorage.setItem('report-designer-onboarded', 'true').
- Implementar el spotlight como un overlay con clip-path o box-shadow de alta opacidad.

ACCESIBILIDAD:
- Todos los handles de resize tienen aria-label descriptivo: 'Redimensionar desde [posición]'.
- El canvas root: role='application' aria-label='Editor de reportes'.
- Elementos del canvas: aria-label con el tipo y nombre del elemento.
- Los atajos de teclado funcionan cuando el canvas tiene foco (no cuando el foco está en
  un input del Properties Panel — detectar con document.activeElement).
- Focus trap dentro del KeyboardShortcutsModal."
```

## Steps (resumen ejecutivo)

1. `useReportCanvas.ts` — hook con HistoryState, 18 acciones, clipboard interno, multi-selección, bounding-box
2. `canvas/ReportCanvas.tsx` — DndContext root + zoom + pan + margin visual + overflow indicators
3. `canvas/CanvasElementHost.tsx` — draggable + 8 handles (calidad Figma) + locked state
4. `canvas/CanvasRuler.tsx` — reglas H y V con unidad configurable
5. `canvas/SmartGuides.tsx` — guías de alineación con fade CSS
6. `canvas/CanvasMinimap.tsx` — minimap esquina inferior derecha
7. `canvas/PositionTooltip.tsx` — tooltip flotante de coordenadas durante drag/resize
8. `canvas/PageTabs.tsx` — tabs multi-página en la parte inferior
9. `elements/*.tsx` — 10 componentes de elemento con handles Figma + locked overlay
10. `DesignerWorkspace.tsx` — shell con Splitter (220px + flex + 280px)
11. `toolbar/DesignerToolbar.tsx` — toolbar 48px con 7 grupos + indicadores
12. `properties/PropertiesPanel.tsx` — TabView 4 tabs (Posición, Estilo, Datos, Elemento)
13. `layers/LayersPanel.tsx` — árbol reordenable con hover bidireccional
14. `preview/LivePreviewPanel.tsx` — modo mock/real + zoom independiente + highlight
15. `lineage/DataLineagePanel.tsx` — grafo dagre + highlight bidireccional
16. `useReportKeyboard.ts` — 20 atajos de teclado
17. `KeyboardShortcutsModal.tsx` — modal de referencia de atajos
18. `DesignerOnboarding.tsx` — overlay de bienvenida (3 pasos, localStorage flag)
19. `canvas/canvas-animations.css` — transiciones CSS para handles, guides, tooltip
20. `app/(dashboard)/reports/designer/[id]/page.tsx` — server component con guard Casbin

## Rules

- `react-patterns.md`: NUNCA `useState` para el estado del canvas — todo via `useReducer`
- `i18n.md`: textos via `useTranslations('reports.designer')`
- `auth-acl.md`: guard `report:template:write` en la página del editor; `report:template:publish` para el botón Publicar
- NO recharts — chart.js únicamente
- PrimeIcons (`pi pi-*`) — sin lucide ni otros sets de iconos
- NO importar de `src/server/` desde componentes del canvas
- Seguir el skill `frontend-design` del repo para tokens de color — nunca hardcodear colores

**DISEÑO:**
- Panel izquierdo (Layers): 220px fijo, mín 180px (PrimeSplitter minSize)
- Panel derecho (Properties): 280px fijo, mín 180px
- Canvas: flex-1 con overflow auto
- Toolbar: 48px de altura, no colapsa en ningún breakpoint
- Handles de resize: 8×8px, fondo blanco, borde `var(--color-border-primary)`, border-radius 2px
- Smart guides: líneas de 1px, color `var(--color-text-info)`, sin sombra ni borde
- Grid del canvas: color `var(--color-border-tertiary)`, nunca hardcodeado
- Conversión pt↔px: 1pt = 1.333px a 96dpi base — toda coordenada se almacena en pt, se renderiza en px

**PERFORMANCE:**
- `React.memo` en cada `CanvasElementHost` — evitar re-renders en cadena al mover un solo elemento
- `useMemo` en `useReportCanvas` para derivar `selectedElements` sin recalcular en cada render
- `LivePreviewPanel` solo se actualiza cuando el hash del canvasJson cambia (useEffect con hash)
- Los thumbnails del minimap se generan con html2canvas en un Web Worker para no bloquear el hilo principal

## Validation

```bash
pnpm test -- apps/web/src/hooks/useReportCanvas.test.ts
pnpm typecheck

# Manual (gate de salida):
# 1. /reports/designer/[id] carga sin errores de consola
# 2. Arrastrar TextElement → aparece en canvas en la posición correcta
# 3. Ctrl+Z → vuelve a la posición anterior (undo)
# 4. Ctrl+Y → rehace (redo)
# 5. Seleccionar 2+ elementos → botones de alineación se activan en toolbar
# 6. Smart guides aparecen al alinear con otro elemento
# 7. Guardar (Ctrl+S) → indicador cambia a 'Guardado' → canvasJson persiste en DB
# 8. Recargar → canvas restaura estado exacto
# 9. Live preview muestra datos mock correctos por tipo de campo
# 10. Data lineage muestra grafo con nodos y edges correctos
```
