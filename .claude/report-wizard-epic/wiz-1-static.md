# wiz-1-static — Static Data: JSON + CSV + ColumnManager
<!-- [WIZ-EPIC] -->

> Requiere wiz-0-shell completo (WizardModal, ColumnManager, DataPreview, WizardData types).

## Objetivo

Implementar el step de "Static Data" del wizard: editor JSON con validación, importación CSV/XLSX, y transformación de columnas lista para pasar al designer.

## WizardStepStatic.tsx

Dos sub-modos seleccionables con tabs:
- **Pegar JSON** (default)
- **Importar archivo** (CSV / XLSX)

### Tab: Pegar JSON

- Textarea `contentEditable` o `<textarea>` con fuente monoespaciada
- Validación en tiempo real con debounce 500ms:
  - ✅ JSON válido y es array → muestra badge "N registros detectados"
  - ⚠️ JSON válido pero no es array → alerta inline "El JSON debe ser un array de objetos"
  - ❌ JSON inválido → mensaje de error con línea/columna del error
- Botón "Formatear JSON" (pretty-print)
- Botón "Limpiar"
- Al validar exitosamente: extrae columnas del primer objeto y puebla `WizardColumn[]`

### Tab: Importar archivo

1. **Dropzone** (área de arrastre o click para seleccionar):
   - Acepta `.csv`, `.xlsx`, `.xls`
   - Tamaño máximo: 10MB
   - Muestra nombre del archivo seleccionado

2. **Al seleccionar archivo**:
   - `POST /api/reports/wizard/csv-parse` (multipart/form-data)
   - Response: `{ sheets: string[], columns: string[], rows: Record<string, unknown>[], totalRows: number }`
   
3. **Si tiene múltiples hojas** (XLSX):
   - Dropdown selector de hoja (muestra todas las hojas)
   - Por defecto: primera hoja
   - Al cambiar hoja → re-fetch

4. **Vista previa de datos** (DataPreview con los primeros 10 rows)

5. **Opción "Usar primera fila como encabezado"** (toggle):
   - Activado por defecto
   - Al desactivar: las columnas se llaman col1, col2, col3…
   - **Botón AI "Sugerir encabezados"** (llama a `wiz-5-ai` endpoint cuando esté disponible, hasta entonces deshabilitado con tooltip "Disponible pronto")

### Transición a ColumnManager

Al hacer clic en "Siguiente" desde el step de Static Data:
- `rawData` se guarda en WizardData
- `columns` se inicializa desde las claves del primer objeto
- El wizard avanza a `WizardStepColumns` (ColumnManager)

## Endpoint: POST /api/reports/wizard/csv-parse

```ts
// Body: FormData con campo 'file'
// Response:
{
  sheets: string[];              // ['Hoja1', 'Hoja2'] o ['Sheet1']
  selectedSheet: string;
  columns: string[];
  rows: Record<string, unknown>[];
  totalRows: number;
  warnings?: string[];           // ej: "3 filas vacías omitidas"
}
```

Implementación:
- Usar `papaparse` para CSV
- Usar `xlsx` (SheetJS) para XLSX/XLS
- Máximo 500 filas en la preview; el JSON final incluye todas
- Ruta: `app/api/reports/wizard/csv-parse/route.ts`
- Auth: `withAuth` requerido

## Validaciones de negocio

- Array vacío `[]` → advertencia pero permite continuar
- Objetos con keys inconsistentes entre filas → normalizar con la unión de todas las keys (missing = null)
- Fecha detectada automáticamente si string matchea `YYYY-MM-DD` o `DD/MM/YYYY`
- Números con coma decimal → normalizar a punto antes de guardar

## Estado del step en WizardData

```ts
staticConfig: {
  source: 'json' | 'csv';
  rawJson?: string;     // el texto que el usuario pegó
  fileName?: string;    // nombre del CSV/XLSX
  sheetName?: string;
}
rawData: Record<string, unknown>[];
columns: WizardColumn[];
```
