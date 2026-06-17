# MASTER PLAN — Report Creation Wizard
<!-- [WIZ-EPIC] TAG: report-wizard — DELETE THIS ENTIRE .claude/report-wizard-epic/ FOLDER WHEN DONE -->

> **Identificador de épica:** `report-wizard`  
> **Para borrar todos los artefactos:** buscar `[WIZ-EPIC]` en `.claude/` y eliminar resultados.  
> **Motivación:** el módulo de reportes debe servir también a usuarios no técnicos, no solo a developers.

---

## Objetivo

Añadir un flujo guiado "Create New Report" (wizard modal) que permita a usuarios sin conocimientos técnicos configurar un datasource, limpiar/transformar sus datos y obtener un reporte sugerido por IA — todo sin tocar el canvas manualmente.

El resultado final del wizard crea un `ReportTemplate` con el datasource ya configurado y redirige al designer donde todo está pre-poblado.

---

## Restricciones de diseño

| Regla | Razón |
|---|---|
| **Solo 1 datasource por reporte** | Feedback de presentación |
| **No usar GraphQL en el wizard** | Excluido por ahora — mantener código existente, no exponer |
| **No romper el designer ni DatasourceEditor existentes** | El wizard es un flujo alternativo, no reemplazo |
| **Cambios aditivos en módulos ajenos** | Misma regla que el RPT-EPIC |
| **Columna calculada = expresión simple** | No código JS arbitrario — solo `campo * 2`, `campo + " texto"` etc. |

---

## Mapa de fases

| Fase | Nombre | Skill | Riesgo | Modelo |
|------|--------|-------|--------|--------|
| **0** | Shell + Card + Navegación del wizard | `wiz-0-shell` | 🟢 BAJO | Sonnet |
| **1** | Datasource: Static Data (JSON + CSV) | `wiz-1-static` | 🟡 MEDIO | Sonnet |
| **2** | Datasource: Internal Query | `wiz-2-internal` | 🟡 MEDIO | Sonnet |
| **3** | Datasource: Prisma Query visual | `wiz-3-prisma` | 🟡 MEDIO | Sonnet |
| **4** | Datasource: REST API | `wiz-4-rest` | 🟢 BAJO | Sonnet |
| **5** | AI Layer (sugerencias + layout auto) | `wiz-5-ai` | 🔴 ALTO | Opus |
| **6** | Finalización + Creación de template | `wiz-6-finish` | 🟡 MEDIO | Sonnet |

---

## Dependencias

```
wiz-0-shell (Modal + WizardShell + Step 1 Nombre)
    └── wiz-1-static  (comparte ColumnManager + DataPreview)
    └── wiz-2-internal (comparte ColumnManager + DataPreview)
    └── wiz-3-prisma  (comparte ColumnManager + DataPreview)
    └── wiz-4-rest    (comparte ColumnManager + DataPreview)
         └── wiz-5-ai  (requiere data final del paso previo)
              └── wiz-6-finish (crea template + redirect designer)
```

Fases 1–4 pueden ejecutarse en paralelo porque comparten los mismos componentes base (ColumnManager, DataPreview) definidos en la fase 0.

---

## Componentes compartidos (creados en wiz-0-shell)

| Componente | Descripción |
|---|---|
| `WizardModal` | Shell del modal multi-step, barra de progreso, navegación Atrás/Siguiente/Finalizar |
| `WizardStepName` | Step 1: nombre + descripción del reporte |
| `WizardStepDsType` | Step 2: selección de tipo de datasource (tarjetas visuales estilo Power BI) |
| `ColumnManager` | Step N: tabla editable de columnas — renombrar, cambiar formato, ocultar, columna calculada |
| `DataPreview` | Vista previa de N filas de la data final (máx. 10) |
| `WizardNavigation` | Pie del modal: botones Atrás / Siguiente / Finalizar |

---

## Flujo completo del wizard

```
[Hub page] → click "Crear reporte" card
    → WizardModal se abre

    Paso 1: Nombre del reporte
    Paso 2: Seleccionar tipo de datasource
    Paso 3: Configurar datasource (varía por tipo)
    Paso 4: Gestión de columnas (ColumnManager)
    Paso 5: Vista previa (DataPreview) + sugerencia IA columnas
    Paso 6: Generar layout IA (opcional) o Finalizar
    
    → POST /api/reports/templates  (crea template con datasource pre-configurado)
    → redirect /reports/designer/[id]
```

---

## Nuevos endpoints de API necesarios

| Método | Ruta | Fase | Propósito |
|--------|------|------|-----------|
| `POST` | `/api/reports/wizard/csv-parse` | wiz-1 | Parsear CSV/XLSX → JSON + columnas |
| `POST` | `/api/reports/wizard/query-preview` | wiz-2 | Ejecutar whitelisted query con params opcionales |
| `POST` | `/api/reports/wizard/prisma-preview` | wiz-3 | Ejecutar query Prisma con where/select/orderBy |
| `POST` | `/api/reports/wizard/rest-fetch` | wiz-4 | Proxy REST: fetch URL + extraer columnas |
| `POST` | `/api/reports/wizard/ai-suggest-columns` | wiz-5 | Sugerir header, tipos, columnas calculadas |
| `POST` | `/api/reports/wizard/ai-generate-layout` | wiz-5 | Generar CanvasState con elementos del designer |

---

## Componentes de datasource por tipo

### Static Data (wiz-1)
- Editor JSON con validación en tiempo real (`jsonlint` o nativo)
- Import CSV/XLSX → parser en el backend → preview de columnas
- Vista de "primera hoja" con nombre seleccionado
- **ColumnManager** para limpiar/transformar
- Botón AI "Sugerir encabezados y tipos"

### Internal Query (wiz-2)  
- Dropdown de queries whitelisted (GET `/api/reports/queries`)
- Radio: **Single row** / **Multiple rows**
- Detección automática de parámetros requeridos
- Formulario de parámetros de prueba (con defaults del backend)
- Preview con datos reales (POST `/api/reports/wizard/query-preview`)
- **ColumnManager** (sin step de "elegir header" porque ya están)

### Prisma Query (wiz-3)
- Dropdown de modelo Prisma (GET `/api/reports/prisma-models`)
- Radio: **Single row** / **Multiple rows**
- Selector visual de campos (checklist con chips)
- WHERE builder:
  - Modo simple: `[campo] [operador] [valor]` → filas visuales
  - Modo avanzado: textarea JSON validado
  - Ambos modos sincronizados (como Portainer)
- ORDER BY visual: campo + ASC/DESC, arrastrables
- Preview (POST `/api/reports/wizard/prisma-preview`)
- **ColumnManager**

### REST API (wiz-4)
- Input URL con soporte `{{params.x}}`
- Headers opcionales (key-value)
- Fetch proxy (POST `/api/reports/wizard/rest-fetch`)
- Extracción automática de columnas del JSON response
- Preview de las primeras 5 filas
- **ColumnManager**

---

## AI Layer (wiz-5)

### Sugerencia de columnas
- Analiza muestra de datos → sugiere:
  - Tipo de dato por columna (número, fecha, texto, moneda)
  - Qué fila es el encabezado (si CSV tiene datos raros)
  - Columnas calculadas obvias (e.g., `total = precio * cantidad`)
- Prompt: `src/server/ai/prompts/wizard-column-suggest.ts`
- Endpoint: `POST /api/reports/wizard/ai-suggest-columns`

### Generación de layout (opcional, paso final)
- Recibe: columnas finales, tipo de datasource, nombre del reporte, muestra de datos
- Genera: `CanvasState` completo con elementos del designer actual (solo tipos existentes)
- Restricción: solo puede usar elementos que YA existen en `elementConfig.ts`
- Si genera tabla → `datasourceId` ya pre-asignado, columnas ya definidas con los campos reales
- Prompt: `src/server/ai/prompts/wizard-layout-generate.ts`
- El usuario puede aceptar el layout generado o ir al canvas vacío

---

## ColumnManager — Especificación

Componente compartido para todos los tipos de datasource.

| Operación | UI |
|---|---|
| Ver columnas | Tabla con nombre, tipo, muestra de valor |
| Renombrar columna | Click en nombre → inline edit |
| Cambiar tipo | Dropdown: Texto / Número / Fecha / Moneda / Booleano |
| Ocultar columna | Checkbox / ícono ojo |
| Reordenar | Drag handle (dnd-kit) |
| Eliminar | Botón papelera |
| Columna calculada | Botón "+ Calculada" → nombre + expresión simple (`campo * 2`, `campo1 + " " + campo2`) |

---

## Qué NO cambia

- `DatasourceEditor.tsx` — sigue existiendo y funcionando en el designer
- `DesignerWorkspace.tsx` — sin cambios
- Todo el canvas/designer existente — sin cambios
- La ruta `GET /api/reports/queries` — reutilizada desde wiz-2
- La ruta `GET /api/reports/prisma-models` — reutilizada desde wiz-3
- GraphQL sigue en el código pero no se expone en el wizard

---

## Archivos nuevos (resumen)

```
apps/web/src/
  app/(dashboard)/reports/wizard/          ← [WIZ-EPIC] nueva carpeta
    page.tsx                               ← redirect o modal trigger
  app/api/reports/wizard/
    csv-parse/route.ts                     ← [WIZ-EPIC]
    query-preview/route.ts                 ← [WIZ-EPIC]
    prisma-preview/route.ts                ← [WIZ-EPIC]
    rest-fetch/route.ts                    ← [WIZ-EPIC]
    ai-suggest-columns/route.ts            ← [WIZ-EPIC]
    ai-generate-layout/route.ts            ← [WIZ-EPIC]
  components/reports/wizard/
    WizardModal.tsx                        ← [WIZ-EPIC] shell
    WizardStepName.tsx                     ← [WIZ-EPIC]
    WizardStepDsType.tsx                   ← [WIZ-EPIC]
    WizardStepStatic.tsx                   ← [WIZ-EPIC]
    WizardStepInternal.tsx                 ← [WIZ-EPIC]
    WizardStepPrisma.tsx                   ← [WIZ-EPIC]
    WizardStepRest.tsx                     ← [WIZ-EPIC]
    WizardStepColumns.tsx                  ← [WIZ-EPIC] ColumnManager
    WizardStepPreview.tsx                  ← [WIZ-EPIC] DataPreview + AI suggest
    WizardStepLayout.tsx                   ← [WIZ-EPIC] AI layout generate
    shared/ColumnManager.tsx               ← [WIZ-EPIC] componente base
    shared/DataPreview.tsx                 ← [WIZ-EPIC] componente base
    shared/WherBuilder.tsx                 ← [WIZ-EPIC] Prisma WHERE visual
  server/ai/prompts/
    wizard-column-suggest.ts               ← [WIZ-EPIC]
    wizard-layout-generate.ts              ← [WIZ-EPIC]
```

**Cambios en archivos existentes:**
- `app/(dashboard)/reports/page.tsx` — agregar card "Crear reporte" al inicio
- `messages/*.json` — claves i18n nuevas bajo `reports.wizard.*`

---

## Orden de ejecución recomendado

1. `wiz-0-shell` — Modal shell + card + Step 1 + Step 2 (elección tipo)  
2. `wiz-1-static` — Static Data completo (con CSV y ColumnManager base)  
3. `wiz-2-internal` — Internal Query  
4. `wiz-3-prisma` — Prisma visual builder  
5. `wiz-4-rest` — REST API  
6. `wiz-5-ai` — Ambas AI features  
7. `wiz-6-finish` — API de creación + redirect + i18n final  
