# wiz-2-internal — Internal (Whitelisted Query)
<!-- [WIZ-EPIC] -->

> Requiere wiz-0-shell. Reutiliza GET /api/reports/queries existente.

## Objetivo

Paso de configuración para queries internas whitelisted. El usuario selecciona la consulta, define si retorna uno o múltiples registros, provee parámetros de prueba opcionales, ve los datos reales de la DB, y ajusta columnas.

## WizardStepInternal.tsx

### Sub-step 1: Selección de consulta

- Dropdown con todas las queries whitelisted (GET `/api/reports/queries`)
- Muestra: nombre de la query + descripción si existe
- Loading state mientras carga
- Al seleccionar:
  - Detecta los parámetros requeridos (del campo `fields` del meta)
  - Muestra radio **Single row / Multiple rows**

### Sub-step 2: Radio Single / Multiple

- **Single row**: el reporte mostrará un valor por campo (label + texto)
- **Multiple rows**: tabla de múltiples registros
- Selección persiste en `wizardData.internalConfig.rowMode`

### Sub-step 3: Parámetros (si los hay)

Para cada parámetro detectado:
- Label con nombre del parámetro
- Input de texto con placeholder "Valor de prueba (opcional)"
- Hint: "Si no completás el valor, se usará el valor por defecto del sistema"
- Los valores por defecto del backend se obtienen de los `defaults` del meta de la query

Si la query NO tiene parámetros: este sub-step se salta automáticamente.

### Sub-step 4: Preview

- Botón "Ver datos" → `POST /api/reports/wizard/query-preview`
- Muestra `DataPreview` con los resultados
- Si es Single row: muestra los campos como pares label/valor
- Si es Multiple: tabla con las primeras 10 filas
- Badge "N registros totales" 
- Si hay error de la DB: mensaje inline, no rompe el wizard

## Endpoint: POST /api/reports/wizard/query-preview

```ts
// Request:
{
  queryKey: string;
  params?: Record<string, string>;  // parámetros de prueba
}
// Response:
{
  rows: Record<string, unknown>[];
  totalRows: number;
  columns: string[];
  error?: string;  // si la query falla
}
```

Implementación: ejecutar la query whitelisted igual que lo hace el worker de generación de reportes — reutilizar la lógica existente de `server/reports/`.

## Transición a ColumnManager

- Headers ya existen en los datos → `showHeaderToggle={false}` en ColumnManager
- Columnas inicializadas desde `columns` del response
- Tipos inferidos automáticamente de los valores

## Estado en WizardData

```ts
internalConfig: {
  queryKey: string;
  rowMode: 'single' | 'multiple';
  params?: Record<string, string>;
}
```
