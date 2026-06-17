<!-- [RPT-EPIC] TAG: reports-module-rebuild | PHASE 6 — Características Avanzadas -->

# Fase 6 — Marketplace, Historial, IA y Monitor

> **Riesgo:** 🟢 BAJO — Features aditivos, no modifican sistemas core.
> **Skill:** `/rpt-6-advanced`
> **Prerequisito:** Fases 2, 3, 4 y 5 completadas.
> **Gate de salida:** Marketplace muestra plantillas, historial lista generados, AI endpoint reconoce template subido.

---

## Objetivo

Implementar las características avanzadas del módulo: marketplace de plantillas, historial de reportes generados, reconocimiento de plantillas con IA (Vision) y extensión del monitor de cola existente.

---

## Contenido extraído del brief

### §15 — Marketplace de reportes

#### §15.1 — Estados de una plantilla

```
borrador      → Solo visible para el autor (isPublished=false, status="draft")
en_revision   → El autor la envió para aprobación (status="pending_review")
publicada     → Visible en el marketplace (isPublished=true, status="published")
deprecada     → No aparece en búsquedas pero sigue funcionando (status="deprecated")
```

Agregar campo `status String @default("draft")` al modelo `ReportTemplate` (o usar el campo `isPublished` existente + un campo `marketplaceStatus`).

#### §15.2 — Importar desde el marketplace

- Importar crea una **copia independiente** en el workspace del usuario
- Los cambios del usuario no afectan la original
- Si la original se actualiza → notificación al usuario (ownerId de la copia recibe notif)
- **Punto a resolver:** ¿Qué pasa con los datasources al importar?
  - Datasources portables: estáticos, APIs públicas → se copian tal cual
  - Datasources internos: requieren reconfiguración → flujo "Setup datasources" post-importación
  - La plantilla importada aparece con badge "Requiere configuración" hasta que el usuario completa

**UI del Marketplace:**
- Grid de cards con: thumbnail (placeholder por categoría si no hay), nombre, categoría, tags, rating, vistas
- Filtros: categoría, tags, engine, solo mis plantillas
- Búsqueda por nombre/descripción
- Card actions: Preview, Importar, Ver detalle
- Usar `src/components/DataBrowser/` como base (vistas table/card/kanban ya existentes)

### §16 — Historial de reportes y log local

#### §16.1 — Modo online (filePath disponible)

Vista para `GeneratedReport` con `isLocal=false`. Columnas:
- Nombre del template, parámetros usados, estado, fecha, tamaño
- Acciones: Ver (iframe), Descargar (presigned URL), Compartir, QR verificador, Duplicar parámetros

#### §16.2 — Modo local (sin enlace)

`isLocal=true` → muestra el registro pero sin enlace de descarga. Badge "Local" en la fila.

**UI:**
- Usar `DataBrowser` del repo (`src/components/DataBrowser/`) para la lista
- Filtros: template, estado, fecha, engine
- El QR verificador solo aparece si el reporte tiene `hash` (fue firmado)

### §19 — Generación de plantillas con IA (Vision)

```typescript
// apps/web/src/app/api/reports/ai/recognize-template/route.ts
// Rate limit: 10 por usuario por hora

async function recognizeTemplate(file: Buffer, mimeType: string) {
  // 1. Convertir a imagen si es PDF o DOCX
  //    PDF → primera página como PNG con pdf-lib
  //    DOCX → LibreOffice (pesado) o mostrar solo HTML preview
  
  // 2. Enviar VÍA PROVIDER POLICY (NO llamar anthropic directo)
  //    src/server/ai/providers/policy.ts con feature tag 'reports:recognize-template'
  const response = await runVision({
    feature: 'reports:recognize-template',
    image: { mediaType: 'image/png', dataBase64: base64Image },
    prompt: TEMPLATE_RECOGNITION_PROMPT,
    maxTokens: 4096,
  });
  
  // 3. Parsear JSON del canvasJson generado por la IA
  // 4. Devolver plantilla parcial para revisión del usuario
}
```

**Prompt de reconocimiento** (en `apps/web/src/server/ai/prompts/report-recognizer.ts`):
- Identificar estructura: header, body, footer, columnas
- Elementos con tipo y posición aproximada (%)
- Variables dinámicas detectadas
- Paleta de colores y tipografía
- Confianza por sección (0–100%)
- Responder **solo** JSON válido `canvasJson` parcial

**UI del reconocedor:**
- Uploader de archivo (PDF, imagen, DOCX)
- Preview del archivo subido
- Botón "Reconocer con IA" → spinner → resultado
- Editor del canvasJson resultante (prellenado en el DesignerWorkspace)
- Indicador de confianza por sección (badge verde/amarillo/rojo)
- Advertencia: "La precisión varía según la complejidad del documento"

### §20 — Monitoreo de la cola

> **Contexto del repo:** `@bull-board/api` ya está instalado y `/admin/queues` existe. Reusar esa ruta; añadir métricas específicas de reportes como widgets extra, NO reemplazar el dashboard.

**Métricas a exponer en `/reports/admin/monitor`:**

```typescript
// apps/web/src/app/api/reports/admin/metrics/route.ts
// Agrega métricas específicas de reportes al bull-board existente

interface ReportMetrics {
  jobsByStatus: { waiting: number; active: number; completed: number; failed: number; delayed: number };
  throughputLast24h: Array<{ hour: string; count: number }>;   // para gráfico
  avgGenerationMs: Record<string, number>;  // por tipo de template
  activeWorkers: number;
  errorRate: number;    // % fallidos en últimas 24h
  cacheHitRate: number; // hit/miss ratio de reportes cacheados en Redis
}
```

**UI:** widgets en `/reports/admin/monitor` que complementan el bull-board en `/admin/queues`.
Usar `chart.js` para el gráfico de throughput (ya instalado, NO agregar otras librerías).

---

## Estructura de archivos

```
apps/web/src/
  components/reports/
    marketplace/
      MarketplaceGrid.tsx       ← Grid de plantillas (reusar DataBrowser)
      MarketplaceCard.tsx       ← Card con thumbnail, tags, acciones
      MarketplaceFilters.tsx    ← Filtros por categoría, tags, engine
      DatasourceSetupDialog.tsx ← Post-importación: configurar datasources internos

    viewer/
      GeneratedReportList.tsx   ← Historial (reusar DataBrowser)
      ReportActions.tsx         ← Ver, descargar, QR, duplicar params

  server/reports/
    ai/
      template-recognizer.ts   ← Lógica de reconocimiento (llama a provider policy)
      prompts/
        report-recognizer.ts   ← Prompt de reconocimiento de plantillas

  server/services/
    marketplace.service.ts     ← Lógica de publicar, importar, deprecar plantillas
    report-history.service.ts  ← Queries del historial con filtros

  app/(dashboard)/reports/
    marketplace/page.tsx       ← MarketplaceGrid
    generated/page.tsx         ← GeneratedReportList
    admin/
      monitor/page.tsx         ← Métricas de cola + link a /admin/queues
      pki/page.tsx             ← Panel PKI (init, certs, revocaciones)

  app/api/reports/
    marketplace/
      route.ts                 ← GET: listar, POST: publicar/importar
      [id]/route.ts            ← PATCH: estado, DELETE: despublicar
    generated/route.ts         ← GET: historial con filtros + paginación
    ai/
      recognize-template/route.ts ← POST: file upload → canvasJson parcial
    admin/
      metrics/route.ts         ← GET: métricas de cola de reportes
```

---

## Pasos de ejecución

### 1. Marketplace

```
Prompt:
"Implementá el marketplace de reportes en apps/web/src/server/services/marketplace.service.ts.
Funciones: publishTemplate (cambia status a 'published'), importTemplate (crea copia independiente
del ReportTemplate con nuevo ownerId; detectar datasources internos y marcarlos para reconfiguración),
listPublished (con filtros por categoría, tags; excluir las del usuario actual si quiere),
deprecateTemplate. UI: MarketplaceGrid reutilizando el componente DataBrowser del repo."
```

### 2. Historial

```
Prompt:
"Implementá el historial de reportes en apps/web/src/app/(dashboard)/reports/generated/page.tsx.
Lista los GeneratedReport del usuario (requestedBy = currentUserId) ordenados por createdAt DESC.
Filtros: template, status (done/failed/pending), engine, rango de fechas.
Acciones por fila: descargar (presigned URL de S3 si filePath existe), ver QR (si tiene hash),
duplicar (pre-carga los params en el generador). Usar DataBrowser del repo."
```

### 3. IA — Reconocimiento de plantillas

```
Prompt:
"Implementá POST /api/reports/ai/recognize-template con rate limit 10/usuario/hora.
Acepta multipart form con un archivo (PDF, PNG, JPG, DOCX).
Para PDFs: usar pdf-lib para extraer la primera página como imagen (o retornar error si no viable).
Llamar al provider policy del repo en src/server/ai/providers/policy.ts con feature='reports:recognize-template'.
El prompt debe pedir: estructura, elementos con tipo+posición en %, variables dinámicas detectadas,
colores y tipografía, confianza por sección. Retornar un canvasJson parcial + array de { section, confidence }."
```

### 4. Panel PKI admin

```
Prompt:
"Implementá la página /reports/admin/pki (permiso: report:pki admin).
Mostrar: estado de la CA (active/uninitialized), lista de UserCertificate activos,
lista de RevokedCertificate. Acciones: 'Inicializar PKI' (llama script pki-init si PKI_INITIALIZED=false),
'Emitir certificado para usuario', 'Revocar certificado', 'Ver audit log de firmas'.
Usar DataTable de PrimeReact."
```

### 5. Monitor de cola (extensión)

```
Prompt:
"Implementá la página /reports/admin/monitor que muestra métricas específicas de reportes.
Llamar a GET /api/reports/admin/metrics (implementar la route). Mostrar:
- 4 KPI cards: jobs pendientes, activos, completados hoy, fallados hoy
- Gráfico de throughput últimas 24h (chart.js, NO recharts)
- Tiempo promedio por tipo de template
- Link destacado al bull-board en /admin/queues
Permisos: solo admin."
```

---

## Reglas críticas

- `ai-service.md`: usar `policy.ts` del repo, NO llamar anthropic directo; registrar en `ai_prompt_log`
- `security.md`: rate limit en `/api/reports/ai/recognize-template`; el file upload debe validar MIME type
- NO instalar un nuevo dashboard de colas — extender el existente en `/admin/queues`
- Marketplace importación: siempre copia independiente, nunca referencia a la original

---

## Gate de salida

```bash
pnpm typecheck

# Tests manuales:
# 1. Publicar una plantilla → aparece en /reports/marketplace
# 2. Importarla → aparece en mis plantillas con ID diferente
# 3. Subir una imagen simple → /api/reports/ai/recognize-template retorna canvasJson parcial
# 4. /reports/generated → lista los reportes generados del usuario con acciones
# 5. /reports/admin/monitor → muestra métricas sin romper /admin/queues
```
