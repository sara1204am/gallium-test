# wiz-3-prisma — Prisma Query Visual Builder
<!-- [WIZ-EPIC] -->

> Requiere wiz-0-shell. Reutiliza GET /api/reports/prisma-models existente.

## Objetivo

Builder visual para queries Prisma, sin que el usuario tenga que escribir JSON. WHERE builder con modo simple + avanzado sincronizados (como Portainer variables), ORDER BY visual, y preview con datos reales.

## WizardStepPrisma.tsx

### Sub-step 1: Selección de modelo

- Dropdown con modelos disponibles (GET `/api/reports/prisma-models`)
- Muestra nombre del modelo + lista de campos disponibles en tooltip/expandible
- Al seleccionar → pre-carga todos los campos disponibles del modelo

### Sub-step 2: Radio Single / Multiple rows

- Igual que Internal: Single row / Multiple rows
- Afecta cómo se muestra el preview y cómo se configura el datasource final

### Sub-step 3: Selección de campos (SELECT)

- Lista de campos del modelo como checkboxes con chips
- "Seleccionar todos" / "Deseleccionar todos"
- Campos obligatorios marcados (e.g., `id` suele ser útil)
- Reordenables con drag (dnd-kit)
- Al cambiar selección → actualiza `prismaConfig.select`

### Sub-step 4: WHERE builder

**Modo simple** (default — visible):

Filas de condición: `[campo ▼] [operador ▼] [valor __________] [x]`

- Campo: dropdown con los campos seleccionados en el paso anterior
- Operador: `es igual a`, `no es igual a`, `contiene`, `empieza con`, `es mayor que`, `es menor que`, `es null`, `no es null`
- Valor: input texto (o sin valor para `is null`)
- Botón "+ Agregar condición"
- Múltiples condiciones → AND implícito

**Modo avanzado** (tab/toggle — oculto por defecto):

- Textarea JSON con el objeto `where` completo de Prisma
- Validación JSON en tiempo real
- Al cambiar de avanzado → simple: intenta parsear y poblar filas (best-effort, muestra advertencia si no puede)
- Al cambiar de simple → avanzado: genera el JSON automáticamente desde las filas

Ambos modos comparten la misma fuente de verdad (`prismaConfig.where`).

### Sub-step 5: ORDER BY visual

- Lista de campos con drag handle
- Cada campo: `[nombre del campo] [ASC ▼]`
- Botón "+ Agregar orden"
- Máx. 3 criterios de ordenación
- Límite de filas: input numérico (default 200, máx 1000)

### Sub-step 6: Preview

- Botón "Ejecutar consulta" → `POST /api/reports/wizard/prisma-preview`
- DataPreview con los resultados
- Badge "N registros"
- Advertencia si supera el límite: "Se muestran los primeros N de M"

## Endpoint: POST /api/reports/wizard/prisma-preview

```ts
// Request:
{
  model: string;
  select: string[];
  where?: Record<string, unknown>;
  orderBy?: Record<string, 'asc' | 'desc'>[];
  take?: number;
}
// Response:
{
  rows: Record<string, unknown>[];
  totalRows: number;
  columns: string[];
  error?: string;
}
```

Reutilizar la lógica existente del datasource `prisma-query` del worker.

## Componente: WhereBuilder.tsx (shared)

```ts
interface WhereBuilderProps {
  fields: string[];
  value: Record<string, unknown>;
  onChange: (where: Record<string, unknown>) => void;
}
```

Componente standalone reutilizable.

## Estado en WizardData

```ts
prismaConfig: {
  model: string;
  rowMode: 'single' | 'multiple';
  select: string[];
  where?: Record<string, unknown>;
  orderBy?: { field: string; dir: 'asc' | 'desc' }[];
  take?: number;
}
```
