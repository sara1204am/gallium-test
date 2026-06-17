# wiz-0-shell — Wizard Shell + Card + Pasos 1 y 2
<!-- [WIZ-EPIC] -->

> Leer MASTER-PLAN.md antes de ejecutar.

## Objetivo

Crear el esqueleto completo del wizard:
1. Card "Crear reporte" en el Hub de reportes (antes de "Plantillas")
2. Modal multi-step con barra de progreso
3. Step 1: Nombre del reporte
4. Step 2: Selección de tipo de datasource (tarjetas visuales)
5. Componentes base compartidos: `ColumnManager`, `DataPreview`

## Lo que NO se toca

- `DatasourceEditor.tsx`, `DesignerWorkspace.tsx`, canvas existente
- Rutas API existentes de reportes

## Archivos a crear

### `app/(dashboard)/reports/page.tsx` — MODIFICAR
Agregar card "Crear reporte" **al inicio** del array `cards`, antes de "Plantillas".  
Es un botón (no Link) que abre el modal `WizardModal`.  
Convertir el componente de server a `'use client'` para manejar el estado `open`.

Card visual diferenciada:
- Icono: `pi-plus-circle`
- Color de fondo: verde suave (`#ecfdf5`) 
- Label: "Crear reporte" / "Nuevo reporte en blanco"
- Badge: "Nuevo" en verde
- Borde punteado para diferenciarlo de navegación

### `components/reports/wizard/WizardModal.tsx`

Shell del modal. Props:
```ts
interface WizardModalProps {
  open: boolean;
  onClose: () => void;
}
```

Estructura interna:
- Usa PrimeReact `Dialog` con `maximizable={false}`, ancho 720px, no dismissable con Esc mientras esté en pasos intermedios
- Barra de progreso superior (steps numerados con línea de conexión, estilo SubscriptionWizard)
- Area de contenido scrollable
- Footer: botones Atrás / Siguiente / Finalizar (condicionados al paso actual)
- Estado interno: `step`, `wizardData` (toda la data acumulada del wizard)

Steps disponibles en la barra:
1. Nombre
2. Tipo de datos
3. Configurar fuente (varía)
4. Columnas
5. Vista previa
6. Layout IA (opcional)

### `components/reports/wizard/WizardStepName.tsx`

- Input "Nombre del reporte" (required, min 3 chars)
- Textarea "Descripción" (opcional)
- Validación inline

### `components/reports/wizard/WizardStepDsType.tsx`

Grid 2x2 de tarjetas seleccionables (estilo Power BI "Obtener datos"):

| Tipo | Ícono | Subtítulo |
|---|---|---|
| `static` | `pi-database` | "JSON o CSV — datos fijos" |
| `internal` | `pi-server` | "Consultas internas del sistema" |
| `prisma-query` | `pi-table` | "Consulta directa a la base de datos" |
| `rest-api` | `pi-globe` | "API externa via HTTP" |

- Tarjeta seleccionada: borde primario, fondo leve, check verde
- `graphql` no se muestra (pero no se borra del código existente)
- Tooltip en cada tarjeta con descripción de cuándo usar

### `components/reports/wizard/shared/ColumnManager.tsx`

Componente reutilizable. Props:
```ts
interface ColumnManagerProps {
  columns: WizardColumn[];
  onChange: (cols: WizardColumn[]) => void;
  sampleData?: Record<string, unknown>[];  // para mostrar muestra de valor
  showHeaderToggle?: boolean;              // false en Internal/Prisma (ya tienen header)
}

interface WizardColumn {
  key: string;          // campo original en la data
  label: string;        // nombre a mostrar (renombrable)
  type: 'text' | 'number' | 'date' | 'currency' | 'boolean';
  visible: boolean;
  isCalculated?: boolean;
  expression?: string;  // solo si isCalculated
}
```

Tabla con columnas:
- Drag handle (dnd-kit) para reordenar
- Checkbox visibilidad
- Input inline para renombrar label
- Dropdown tipo (Texto/Número/Fecha/Moneda/Booleano)
- Muestra de valor (primera fila de sampleData)
- Botón eliminar (para datos estáticos)
- Botón "+ Columna calculada" al pie

**Columna calculada**: modal simple con nombre + textarea expresión. Expresiones soportadas: operaciones aritméticas básicas entre campos, concatenación de strings. Placeholder: `{{precio}} * {{cantidad}}`

### `components/reports/wizard/shared/DataPreview.tsx`

Props:
```ts
interface DataPreviewProps {
  columns: WizardColumn[];
  rows: Record<string, unknown>[];
  loading?: boolean;
  maxRows?: number; // default 10
}
```

- Tabla HTML simple, scrollable horizontalmente
- Spinner mientras `loading`
- Badge "Mostrando X de Y filas"
- Filas con zebra striping

## Tipos compartidos

Crear `components/reports/wizard/wizard.types.ts`:
```ts
export interface WizardData {
  name: string;
  description?: string;
  dsType: 'static' | 'internal' | 'prisma-query' | 'rest-api';
  // rellenado por cada step de datasource:
  rawData?: Record<string, unknown>[];      // data pre-transform
  finalData?: Record<string, unknown>[];    // data post-ColumnManager
  columns?: WizardColumn[];
  // config específica por tipo:
  staticConfig?: { source: 'json' | 'csv'; rawJson?: string };
  internalConfig?: { queryKey: string; rowMode: 'single' | 'multiple'; params?: Record<string, string> };
  prismaConfig?: { model: string; select: string[]; where?: object; orderBy?: object; rowMode: 'single' | 'multiple' };
  restConfig?: { url: string; headers?: Record<string, string>; params?: Record<string, string> };
  // AI:
  aiLayoutAccepted?: boolean;
  generatedCanvasState?: unknown;
}
```

## i18n

Agregar bajo `reports.wizard.*` en todos los `messages/*.json`:
- `title`, `subtitle`
- `steps.name`, `steps.dsType`, `steps.configure`, `steps.columns`, `steps.preview`, `steps.layout`
- `dsTypes.static`, `dsTypes.internal`, `dsTypes.prisma`, `dsTypes.rest`
- `nav.back`, `nav.next`, `nav.finish`, `nav.skip`

## Validaciones

- No avanza del Step 1 si nombre está vacío o < 3 chars
- No avanza del Step 2 si no hay tipo seleccionado
- Barra de progreso muestra visualmente qué steps están completos
