# wiz-5-ai — AI Layer: Column Suggest + Layout Generate
<!-- [WIZ-EPIC] -->

> Requiere wiz-0-shell + al menos wiz-1-static completo para probar.  
> Modelo recomendado: **Opus** (para layout generation). Column suggest puede usar Sonnet.

## Objetivo

Dos funciones de IA integradas en el wizard:
1. **Sugerencia de columnas**: detecta tipos, headers y columnas calculadas obvias
2. **Generación de layout**: genera un `CanvasState` completo con elementos del designer actual

Ambas son **opcionales** — el usuario puede ignorarlas y continuar el flujo manual.

---

## AI Feature 1: Sugerencia de columnas

### Dónde aparece

En `WizardStepColumns` (paso de ColumnManager), botón "✨ Sugerir mejoras" en el header.

### Qué hace

1. Envía muestra de datos (primeras 20 filas) + columnas actuales al endpoint
2. Recibe sugerencias:
   - Tipo recomendado por columna (texto, número, fecha, moneda, booleano)
   - Nuevo label sugerido si el nombre técnico es críptico (e.g., `tot_imp_neto` → "Total Importe Neto")
   - Columnas calculadas sugeridas (si detecta que se pueden derivar)
3. Muestra las sugerencias en un panel lateral o modal "Aplicar sugerencias de IA"
4. El usuario puede aplicar todas, algunas, o ninguna
5. Las columnas calculadas sugeridas se agregan con expresión pre-rellenada

### Endpoint: POST /api/reports/wizard/ai-suggest-columns

```ts
// Request:
{
  sampleRows: Record<string, unknown>[];   // máx 20 filas
  columns: { key: string; label: string; type: string }[];
  reportName?: string;
}
// Response:
{
  suggestions: {
    key: string;
    suggestedLabel?: string;
    suggestedType?: 'text' | 'number' | 'date' | 'currency' | 'boolean';
    confidence: number;        // 0-1
    reason?: string;           // explicación breve
  }[];
  calculatedSuggestions?: {
    name: string;
    expression: string;
    reason: string;
  }[];
}
```

### Prompt: `server/ai/prompts/wizard-column-suggest.ts`

```
Sistema: Eres un analista de datos experto en reportes empresariales.
Se te provee una muestra de datos y la lista de columnas actuales.
Tu tarea es sugerir mejoras para hacer el reporte más legible.

Reglas:
- Solo sugiere cambios obvios y seguros
- Los labels sugeridos deben ser en español, sin abreviaciones
- Los tipos deben ser conservadores (prefer 'text' over 'number' si no estás seguro)
- Columnas calculadas solo si la fórmula es trivial y el resultado es útil
- Responde en JSON válido, sin prose
```

---

## AI Feature 2: Generación de layout

### Dónde aparece

`WizardStepLayout` — último paso del wizard (antes de Finalizar).

Dos opciones en este paso:
- **"Crear reporte con IA"** (botón primario) — genera el layout
- **"Ir al canvas vacío"** (botón secundario) — finaliza sin layout

### Qué hace

1. Envía: nombre del reporte, columnas finales, muestra de datos, tipo de datasource, `rowMode` si aplica
2. Recibe: `CanvasState` completo con elementos del designer
3. Muestra preview estático del layout generado (screenshot-style o miniatura SVG)
4. El usuario puede:
   - **Aceptar** → se guarda el `CanvasState` junto con el template
   - **Rechazar** → va al canvas vacío (datasource pre-configurado de todos modos)
   - **Regenerar** → llama al endpoint de nuevo

### Restricciones críticas para el prompt

El modelo SOLO puede usar elementos existentes en `elementConfig.ts`:
- `text`, `table`, `chart`, `image`, `qr`, `barcode`, `signature`, `page-number`, `subreport`, `conditional`

Cuando genera una tabla:
- `props.columns` deben tener `field` = keys reales de las columnas del datasource
- `props.datasourceId` = el ID del datasource que se creará (usar placeholder `"__ds__"`)

Cuando genera texto con binding:
- `binding` debe ser una key real de las columnas

### Endpoint: POST /api/reports/wizard/ai-generate-layout

```ts
// Request:
{
  reportName: string;
  description?: string;
  columns: WizardColumn[];
  sampleRows: Record<string, unknown>[];
  dsType: string;
  rowMode?: 'single' | 'multiple';
  pageSize?: 'A4' | 'Letter';  // default A4
}
// Response:
{
  canvasState: CanvasState;   // de @ga10/shared
  explanation: string;        // qué generó y por qué
  elements: string[];         // lista de tipos de elementos usados
}
```

### Prompt: `server/ai/prompts/wizard-layout-generate.ts`

El prompt debe incluir:
1. La especificación completa de `CanvasState` y `CanvasElement` del sistema
2. Los tipos de elementos disponibles y sus `defaultProps`
3. Las dimensiones de página A4 (595 × 842 pt)
4. Las columnas y datos del reporte
5. Instrucción de generar un layout profesional y usable
6. Instrucción de que `datasourceId` use el placeholder `"__ds__"` (se reemplaza al crear el template)

---

## Sustitución de placeholder

En `wiz-6-finish`, al crear el template:
1. Crear el datasource → obtener su `id`
2. Recorrer el `canvasState` generado y reemplazar `"__ds__"` por el `id` real
3. Guardar el template con el `canvasState` ya correcto

---

## Rate limiting

Ambos endpoints deben tener rate limiting:
- Column suggest: 10 req/min por usuario
- Layout generate: 3 req/min por usuario (caro en tokens)
