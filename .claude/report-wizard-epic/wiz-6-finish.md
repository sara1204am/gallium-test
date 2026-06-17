# wiz-6-finish — Finalización + Creación del Template
<!-- [WIZ-EPIC] -->

> Requiere wiz-0-shell completo + al menos 1 paso de datasource completo.

## Objetivo

Conectar la data final del wizard con la creación real de un `ReportTemplate` en la DB, con el datasource pre-configurado y el layout IA (si fue aceptado), y redirigir al designer.

---

## Flujo de finalización

1. Usuario hace clic "Finalizar" en el último paso del wizard
2. Se construye el payload completo del template:

```ts
// wizardData → template payload
{
  name: wizardData.name,
  description: wizardData.description,
  datasource: buildDatasource(wizardData),   // ver abajo
  canvasState: wizardData.aiLayoutAccepted
    ? replacePlaceholder(wizardData.generatedCanvasState, dsId)
    : buildEmptyCanvas(),
}
```

3. `POST /api/reports/templates` (endpoint existente) + adaptación si es necesaria
4. Si success → `router.push('/reports/designer/' + template.id)`
5. Si error → toast de error, el wizard permanece abierto

---

## buildDatasource(wizardData): Datasource

Función que convierte `WizardData` en un objeto `Datasource` de `@ga10/shared`:

```ts
function buildDatasource(data: WizardData): Datasource {
  const id = crypto.randomUUID();
  const name = data.name;
  
  // Columnas → fields
  const fields = data.columns?.filter(c => c.visible).map(c => c.key) ?? [];
  
  switch (data.dsType) {
    case 'static':
      return {
        id, name, type: 'static',
        data: applyColumnTransforms(data.finalData ?? data.rawData, data.columns),
        fields,
      };
    case 'internal':
      return {
        id, name, type: 'internal',
        queryKey: data.internalConfig!.queryKey,
        fields,
        sampleData: applyColumnTransforms(data.rawData, data.columns),
        params: buildParamDefs(data.internalConfig!.params),
      };
    case 'prisma-query':
      return {
        id, name, type: 'prisma-query',
        model: data.prismaConfig!.model,
        select: data.prismaConfig!.select,
        where: data.prismaConfig!.where,
        orderBy: buildOrderBy(data.prismaConfig!.orderBy),
        take: data.prismaConfig!.take ?? 200,
        fields,
        sampleData: applyColumnTransforms(data.rawData, data.columns),
      };
    case 'rest-api':
      return {
        id, name, type: 'rest-api',
        url: data.restConfig!.url,
        fields,
        sampleData: applyColumnTransforms(data.rawData, data.columns),
      };
  }
}
```

### applyColumnTransforms

Función que aplica las transformaciones del ColumnManager a los datos raw:
- Renombrar keys (si label difiere de key original)
- Filtrar columnas ocultas (`visible = false`)
- Evaluar columnas calculadas (expresiones simples)
- Aplicar conversión de tipo (string → number, string → date, etc.)

---

## buildEmptyCanvas(): CanvasState

Canvas A4 vacío con el datasource ya pre-asignado (para que el usuario lo vea disponible al abrir el designer):

```ts
{
  schemaVersion: 1,
  pages: [{
    id: crypto.randomUUID(),
    size: 'A4',
    orientation: 'portrait',
    margins: { top: 40, right: 40, bottom: 40, left: 40 },
    elements: [],
  }],
  selectedPageId: null,
  selectedElementIds: [],
}
```

---

## Estado de carga (Finalizar)

Durante la creación del template:
- Botón "Finalizar" → spinner, texto "Creando reporte…"
- El wizard muestra overlay de carga semi-transparente
- No permitir cerrar el modal mientras está cargando

---

## Adaptación del endpoint existente

Verificar si `POST /api/reports/templates` ya acepta `canvasState` y `datasources[]` en el body.

Si no acepta `datasources` como parte del body de creación inicial → agregar esa capacidad.

El template se crea con:
- `name`, `description`
- `canvasState` (JSON serializado)
- `datasources: [datasource]` (el único datasource del wizard)

---

## i18n final

Completar todas las keys `reports.wizard.*` faltantes en los 7 idiomas del proyecto:
- `ar.json`, `de.json`, `en.json`, `es.json`, `fr.json`, `it.json`, `pt.json`

---

## Regression check

Después de implementar wiz-6:
- Verificar que el designer sigue abriendo templates existentes correctamente
- Verificar que `DatasourceEditor` del designer sigue funcionando (sin cambios)
- Verificar que `POST /api/reports/templates` sin wizard también sigue funcionando
