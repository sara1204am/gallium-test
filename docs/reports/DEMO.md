# Módulo de Reportes — Guía de Demo

> Guía detallada de **todo lo que se puede hacer** en el módulo de reportes de gallium-10:
> wizard, designer, generación, flujos draft/publish, suscripciones, broadcasting,
> Reporte-como-API, reportes públicos, firmas y verificación, marketplace e import por IA.
>
> Basada en el código actual (`apps/web/src/**/reports`, `apps/worker/src/jobs`, `packages/shared`).
> Pensada para guiar un demo en vivo. Las rutas son URLs reales de la app.

---

## 0. Visión general

El módulo cubre el ciclo completo de un reporte:

```
CREAR (Wizard) → DISEÑAR (Designer) → PUBLICAR (versión) → GENERAR (PDF/DOCX)
                                                              ├─ Bajo demanda (botón)
                                                              ├─ Suscripción (cron)
                                                              ├─ Broadcasting (masivo)
                                                              ├─ Reporte-como-API (API key)
                                                              └─ Público (sin sesión)
                                          ↳ FIRMAR (PKI / DocuSeal) → VERIFICAR (QR /verify)
```

**Dos motores de render** (selección automática):
- **Frontend** (`@react-pdf`) — síncrono, rápido, para reportes simples.
- **Backend** (Puppeteer/HTML en el worker) — para reportes grandes, firmados, con subreportes o gráficos complejos.

**Modelo draft/publish:** editas un **borrador**; al **publicar** se congela una **versión** (snapshot). Los usuarios finales siempre reciben la versión publicada; el autor puede previsualizar el borrador.

### Mapa rápido de URLs

| URL | Qué es |
|---|---|
| `/reports` | Hub del módulo (tarjetas: plantillas, suscripciones, broadcasting, generados, marketplace) + botón "Crear reporte" |
| `/reports/templates` | Lista de plantillas (crear, editar, duplicar, publicar, ciclo de vida, importar de marketplace) |
| `/reports/templates/review` | Cola de aprobación (solo con permiso `report:publish`) |
| `/reports/designer/[id]` | Editor de canvas (designer) |
| `/reports/generated` | Historial de reportes generados (descargar, estado) |
| `/reports/subscriptions` · `/new` | Suscripciones programadas (cron) |
| `/reports/broadcasting` · `/new` · `/[id]` | Envíos masivos |
| `/reports/marketplace` | Catálogo de plantillas publicadas para importar |
| `/reports/admin/api-keys` | Gestión de API keys (Reporte-como-API) |
| `/reports/admin/monitor` | Monitor de la cola de generación |
| `/reports/admin/pki` | Panel PKI (CAs, certificados, auditoría de firmas) |
| `/public-reports/[slug]` | Visor de reporte público (sin sesión) |
| `/verify/[hash]` | Verificación pública de autenticidad/firma |

### Permisos (Casbin)
- `report:template:write` → abrir el designer / editar.
- `report:template:publish` (alias `report:publish`) → publicar, aprobar/rechazar, despublicar.
- `report:schedule` → crear suscripciones.
- `report:broadcast` → crear broadcasting.
- `report:apikey` → administrar API keys.

---

## 1. Crear un reporte — el Wizard

**Entrada:** `/reports` → "Crear reporte" (abre `WizardModal`). 6 pasos con barra de progreso.

1. **Nombre y descripción** — nombre (≥3 caracteres) + descripción opcional.
2. **Tipo de datasource** — 4 tarjetas:
   - **Static (JSON/CSV)** — pegas/subes un array JSON o un CSV; detecta filas y columnas automáticamente.
   - **Internal (query whitelisted)** — eliges una query registrada y segura (ej. `beneficiary-list`, `beneficiary-detail`). Modo fila única o múltiple. Aplica seguridad por oficina.
   - **Prisma (constructor visual)** — eliges un modelo Prisma + campos (`select`) + filtros (`where` visual, soporta parámetros `{{param}}`) + `orderBy` + `take`. Botón de preview.
   - **REST API** — URL + método (GET/POST) + headers + query params + body; preview. (GraphQL existe como tipo de datasource interno, no en el wizard.)
3. **Configurar datasource** — formulario dinámico según el tipo elegido (arriba).
4. **Columnas** — gestor de columnas (drag para reordenar): por columna ⇒ visibilidad, etiqueta, **tipo** (text/number/date/currency/boolean, con selector de moneda), valor de muestra. **Columnas calculadas** vía diálogo con 3 modos: prompt en lenguaje natural (**IA**), constructor guiado, o expresión cruda (`{{ventas}} * 1.16`).
5. **Vista previa** — tabla de muestra (hasta ~15 filas) para validar datos/columnas.
6. **Layout** — dos caminos:
   - **Generar con IA** (recomendado) — la IA elige elementos (tablas/gráficos) y arma el layout a partir de las columnas y datos de muestra.
   - **Empezar vacío** — canvas A4 en blanco.

Al **Finalizar** se crea la plantilla y se abre el **designer** (`/reports/designer/{id}`).

> **Demo sugerido:** crea uno "Internal → beneficiary-list" para mostrar seguridad por oficina, y otro "Static JSON" para mostrar columnas calculadas + layout IA.

---

## 2. Diseñar — el Designer (`/reports/designer/[id]`)

Editor WYSIWYG tipo Figma/Tableau. Áreas: **paleta** (izq) · **capas** · **canvas** (centro) · **propiedades** (der) · barra superior.

### 2.1 Tipos de elemento (paleta)
`text` · **`number`** (decimales, separador de miles, prefijo/sufijo, signo) · `table` · `chart` (barras/línea/torta/área) · `image` (URL o subida base64) · `qr` · `barcode` (CODE128/EAN/UPC) · `signature` · **`docuseal-signature`** (firma electrónica interactiva, 1 por plantilla) · `page-number` · `subreport` (incrusta otra plantilla) · `conditional` (muestra/oculta según expresión) · `shape` (rectángulo/elipse/línea/triángulo/banda).

### 2.2 Canvas / edición
- Arrastrar, redimensionar, rotar; **multi-selección** (lasso + Shift/Ctrl).
- **Reglas, grilla, smart guides** (snap), **zoom** 25%–400%, pan.
- **Undo/redo**, copiar/pegar/duplicar, alinear y ordenar (z-index) por menú contextual.
- **Páginas**: tamaño (A4/A3/A5/Letter/Legal), orientación, márgenes.
- **Zonas header/footer** independientes, con **presets** (nº de página, fecha, organización…).
- **Atajos de teclado** (modal de ayuda).

### 2.3 Panel de Propiedades (pestañas)
- **Posición** — X/Y/ancho/alto/rotación/visibilidad.
- **Style** (elementos de texto) — presets tipográficos, tamaño, peso, itálica, alineación, color de texto, fondo, borde. **➕ Color condicional** (ver 2.5).
- **Datos** — datasource vinculado + binding de campo. Para **tabla**: editor de columnas (campo, encabezado, ancho, formato, visibilidad, color de texto/fondo) **+ Color condicional por columna** (ver 2.5). Para **gráfico**: tipo + ejes X/Y.
- **Elemento** — props específicas del tipo (contenido del texto, formato del número, valor del QR, formato del barcode, rol DocuSeal, etc.).

### 2.4 Vinculación de datos (binding)
- Un elemento se vincula a **una** datasource (`datasourceId`) y lee un campo (`binding`, ej. `persona.nombre`).
- Con una sola datasource, los elementos de datos se auto-vinculan.
- Tokens `{{campo}}` en textos/URLs se resuelven contra la fila.

### 2.5 Color condicional (texto y columnas de tabla)
Reglas `condición → color` autoradas con el **mismo builder de 3 modos** que las fórmulas (**crudo / guiado / IA**). Gana la primera regla que cumple; si ninguna, el color estático.
- En **columnas de tabla**: pestaña Datos → expande la columna → "Color condicional".
- En **texto**: pestaña **Style** → "Color condicional".
- `{{value}}` = valor de la celda/elemento; también puedes usar otros campos de la fila.
- Ejemplo clásico: `{{value}} === 0` → amarillo, `{{value}} < 0` → rojo, `{{value}} > 0` → verde.
- Se aplica en el canvas **y** en el PDF/DOCX generado.

### 2.6 Vista previa en vivo
- **Mock** (datos de ejemplo del datasource) vs **Real** (ejecuta la query; botón "Actualizar").
- Inputs de parámetros por datasource; preview página por página con tipografía real.

### 2.7 Data lineage
Panel que muestra el grafo datasource → elementos, con estado de salud (ok / vacío / error).

### 2.8 Copilot (edición por lenguaje natural)
Caja de comandos: escribes "haz la tabla más grande y agrega un título arriba" → la IA devuelve operaciones que se aplican sobre el canvas (los elementos no tocados se preservan; es undo-able). Feedback: "Aplicadas N operaciones / N omitidas".

### 2.9 Guardar / Publicar / versionado
- **Guardar** → persiste el **borrador** (canvas + datasources + parámetros). No afecta a los usuarios finales.
- **Publicar** → crea una **versión inmutable** (snapshot completo) y la marca como servida (`v1`, `v2`, …). Desde ese momento los usuarios finales ven esa versión.
- **Publicar cambios** → cuando el borrador difiere de la versión publicada, el botón cambia automáticamente a este estado (naranja). Auto-guarda y publica una nueva versión.
- **Despublicar** → vuelve a borrador (deja de servirse por slug/público).
- El autor puede **probar el borrador** (generar con `draft: true`) sin afectar a nadie.

> **Demo clave:** publica (v1) → genera y muestra el PDF → edita un título y guarda → el botón pasa a "Publicar cambios" → genera de nuevo (sigue saliendo v1) → "Publicar cambios" (v2) → genera (ahora v2). Esto demuestra el **desacople** borrador↔producción.

---

## 3. Generar un reporte (bajo demanda)

### Desde la UI
- **`<ReportButton>`** — botón reutilizable (ej. "Exportar nómina" en `/beneficiaries`). Muestra progreso, gestiona la firma y abre el PDF.
- **`GenerateReportDialog`** — diálogo con formulario de **parámetros**, formato y (para el autor) toggle borrador/publicado.

### Flujo (hook `useReport`)
1. `slug → templateId` (`GET /api/reports/by-slug/{slug}`).
2. `POST /api/reports/generate` con `{ templateId, params, output, engine }`.
3. Según el motor: **frontend** = listo síncrono → `download`; **backend** = `jobId` → poll `GET /api/reports/status/{jobId}` → `download`.

### Selección de motor (automática)
Va a **backend** si: requiere firma (PKI o DocuSeal), `pageCount > 5`, `dataRowCount > 500`, hay subreportes o gráficos complejos. Si no, **frontend**.

### Formatos de salida
- **PDF** (ambos motores; firmados vía PKI en backend).
- **DOCX** (tablas, texto, número, imagen, page-number, shape; cabeceras).
- **Preview** (efímero, no se guarda).
- **Local** — bytes inline (base64), sin almacenar en storage (descarga directa en el navegador).

### Parámetros y seguridad
- Los params se **validan y coercionan** por tipo (string→número/fecha) antes de ejecutar queries.
- **Widgets**: selector de entidad (beneficiario/oficina), enum, fecha (incluye expresiones dinámicas: `hoy`, `ayer`, `inicio_mes_anterior`, …).
- **Seguridad a nivel de fila (RLS)**: las queries whitelisted filtran por las oficinas del usuario (admin ve todo). Ej. `beneficiary-list` solo devuelve beneficiarios de tus oficinas.

---

## 4. Suscripciones (reportes programados) — `/reports/subscriptions`

Generación recurrente por cron y entrega automática.

**Crear** (`/new`, wizard): plantilla → parámetros → **cron** + zona horaria → **canal de entrega** (email o webhook) + destinatario → revisar.
- `runAsService` (solo admin): ejecuta con alcance de toda la organización.
- Estados: `ACTIVE` / `PAUSED` / `EXPIRED`; se registra cada ejecución (`SubscriptionExecution`: running/success/failed/skipped) y se calcula el `nextRunAt`.

**Cómo corre** (worker `report-subscription.job`): el scheduler dispara → resuelve params dinámicos de fecha en la zona horaria → resuelve datos (snapshot publicado) → genera (backend, PDF) → entrega → registra ejecución → emite evento WebSocket `subscription:executed`.

**Entrega:**
- **Email** (SMTP/Gmail): asunto "Reporte {nombre} listo" + enlace de descarga **público por hash** (el destinatario no es el solicitante).
- **Webhook**: POST firmado **HMAC-SHA256** (`X-Ga10-Signature`), con guardia anti-SSRF (bloquea IPs privadas) y timeout.

---

## 5. Broadcasting (envío masivo) — `/reports/broadcasting`

Envía un reporte **personalizado por destinatario** a muchos a la vez (hasta 10.000).

**Crear** (`/new`): plantilla → **params compartidos** + destinatarios. Dos modos de destinatarios:
- **Lista explícita** (CSV/JSON con `externalId, name, email, extraParams`).
- **Resolución server-side**: fuente de entidad + filtros (ej. beneficiarios activos), con la misma RLS; un parámetro "binding" liga cada destinatario al parámetro de la plantilla (personalización).

**Cómo corre** (worker `report-broadcast.job`): un job por destinatario (concurrencia 3) → mezcla params compartidos + por-destinatario → genera (backend) → entrega (email/webhook) → actualiza estado del destinatario.
- **Progreso en vivo**: `/reports/broadcasting/[id]` + evento WebSocket `broadcast:progress` (sentCount/failedCount/totalCount).
- **Reintento** de fallidos (botón + backoff de BullMQ).

---

## 6. Reporte-como-API + API Keys — `/reports/admin/api-keys`

Permite que sistemas externos generen un reporte por HTTP.

- **Endpoint**: `GET|POST /api/reports/v1/{slug}` con header `x-api-key` o `Authorization: Bearer …`.
- **Params** como query string (`?id=...&status=active`).
- **Respuesta**: PDF inline (motor frontend) o `{ jobId, … }` 202 (motor backend, para reportes grandes).
- **API keys**: se crean con `name`, `allowedSlugs` (a qué reportes acceden), `rateLimit` (def. 60/h) y expiración. La clave completa se muestra **una sola vez** (se guarda hasheada). Listado sin secretos para auditoría.

---

## 7. Reportes públicos (sin sesión) — `/public-reports/[slug]`

Comparte un reporte por enlace público.

- Requiere `isPublished` + `publicConfig.isPublic`.
- **`publicConfig`**: `paramsLocked` (oculta el formulario), `showWatermark` ("Copia no oficial" horneada en el PDF), `requireCaptcha` (gancho; sin proveedor cableado aún), `hiddenFields` (oculta elementos por id), `rateLimitPerIp`, `globalRateLimit`, `expiresAt`.
- **Generación**: `POST /api/reports/generate/public` (rate-limit por IP + global), devuelve el PDF.
- **Ejemplo seeded**: `demo-public` → `/public-reports/demo-public` (datos estáticos, watermark, token `{{currentDate}}`).

---

## 8. Firmas y verificación

### PKI / PAdES (firma digital del documento)
- Plantilla con `requiresSignature: true` → fuerza motor backend.
- El worker firma el PDF (CA raíz + intermedia + cert por reporte), guarda `SignatureAuditLog` y el hash.
- **Panel PKI** (`/reports/admin/pki`): inicializa CAs, ve certificados y auditoría; endpoint CRL.
- **Verificación**: `/verify/{hash}` (público, sin auth — el hash es la credencial). `verifyMode`:
  - `preview` → muestra el documento en la página.
  - `confirm` → solo confirma la firma sin exponer el documento.

### DocuSeal (firma electrónica externa interactiva)
- Plantilla con un elemento **`docuseal-signature`** (1 por plantilla) → `requiresDocusealSignature`.
- Flujo: genera PDF (sin firmar) → crea tarea DocuSeal (`ReportSignature: pending`) → el `ReportButton` detecta la firma pendiente y abre el **modal DocuSeal** → el usuario firma → el webhook de DocuSeal devuelve el PDF firmado y marca `completed`.

### QR verificador
- Elementos QR/firma pueden resolver al **`{{verifyUrl}}`** = `/verify/{reportId}`. Ejemplo: la **constancia** seeded lleva QR a su verificación.

---

## 9. Historial de generados — `/reports/generated`

Lista los reportes generados (por el usuario): plantilla, estado (done/failed/pending), motor, formato, tamaño, páginas, hash, firmado en, error. Descarga autenticada (`/api/reports/download/{id}`) o pública por hash. Los reportes "local" quedan registrados aunque no se almacenen en storage.

---

## 10. Marketplace + ciclo de vida — `/reports/marketplace`

- **Ciclo de vida** de una plantilla: `draft → in_review → published → deprecated` (y `rejected`).
- **Cola de revisión** (`/reports/templates/review`) para quien tiene `report:publish`: aprobar/rechazar.
- **Marketplace**: navegar plantillas publicadas (filtros por categoría/engine/tags/búsqueda), **importar** una copia (queda con `sourceTemplateId` para rastrear actualizaciones).
- **Actualizaciones**: si la fuente cambia, la copia muestra "actualización disponible" → **Sincronizar** (con confirmación) o **Ignorar**.

---

## 11. Import por IA (de imagen/PDF a diseño)

Reconoce el diseño de un documento existente y lo convierte en plantilla.
- **Reconocer**: `POST /api/reports/ai/import-document` (imagen PNG/JPG/WebP/GIF o PDF, máx. 10MB; valida magic-bytes + antivirus; rate-limit 25/h). PDF se rasteriza y se pasa por Vision.
- **Refinar**: `POST /api/reports/ai/import-document/refine` con feedback ("mueve el logo a la derecha").
- **Generar**: convierte el spec reconocido en canvas / plantilla.
- **Estado**: imagen y PDF funcionan; DOCX queda pendiente (requiere LibreOffice en el contenedor del worker).

---

## 12. Resumen de funciones con IA

| Función | Dónde | Qué hace |
|---|---|---|
| Sugerir columnas | Wizard · paso columnas | Detecta/propone columnas derivadas (ej. Total = Cant × Precio) |
| Expresión de columna calculada | Wizard / Designer | Lenguaje natural → fórmula `{{campo}}` |
| Expresión (fórmula/condición) | Designer (builder 3 modos) | NL → agregados/condiciones para fórmulas y color condicional |
| Generar layout | Wizard · paso layout | Arma el canvas inicial (tablas/gráficos/posiciones) |
| Copilot | Designer | Edita el canvas por lenguaje natural |
| Import de documento | Designer/Copilot | Imagen/PDF → diseño (Vision) |

---

## 13. Integración con la app (ejemplos seeded)

4 plantillas creadas por el seed (`pnpm --filter @ga10/web run db:seed -- --reports-only` para recrearlas):

| Slug | Qué demuestra |
|---|---|
| `ficha-beneficiario` | Ficha individual (detalle, 2 columnas, logo, motor frontend) |
| `roster-beneficiarios-oficina` | Nómina con tabla + **RLS por oficina**; usado por el botón "Exportar nómina" en `/beneficiaries` |
| `constancia-beneficiario` | Certificado con **firma PKI** + **QR verificador** (motor backend) |
| `demo-public` | Reporte **público** con watermark y `{{currentDate}}` |

En `/beneficiaries` el botón usa `<ReportButton reportSlug="roster-beneficiarios-oficina">` — desacoplado del motor: la página solo conoce el slug.

---

## 14. Guion sugerido para el demo (~15–20 min)

1. **Hub** (`/reports`) — panorama de capacidades.
2. **Wizard** — crea un reporte Static con una columna calculada por IA → genera layout con IA → entra al designer.
3. **Designer** — muestra paleta y agrega un **número** y una **tabla**; vincula datos; **color condicional** (0/+/− en una columna y en un texto); vista previa mock/real; copilot ("agrega un título arriba").
4. **Publicar** — publica v1; demuestra **draft vs publish**: edita, "Publicar cambios" → v2.
5. **Generar bajo demanda** — ve a `/beneficiaries`, "Exportar nómina" (muestra **RLS por oficina**) → PDF.
6. **Constancia firmada** — genera `constancia-beneficiario` → firma PKI → escanea el **QR** → `/verify`.
7. **Suscripción** — crea una con cron + email (o webhook).
8. **Broadcasting** — crea uno con destinatarios + personalización; muestra progreso en vivo.
9. **Reporte público** — abre `/public-reports/demo-public` (sin sesión, watermark).
10. **Reporte-como-API** — crea una API key y haz `GET /api/reports/v1/roster-beneficiarios-oficina` con la key.
11. **Marketplace** — publica al marketplace e importa una copia.
12. (Opcional) **Import por IA** — sube una imagen de un reporte y conviértela en plantilla.

---

## 15. Notas de entorno / setup para el demo

- Re-seedear las plantillas integradas: `pnpm --filter @ga10/web run db:seed -- --reports-only`.
- Levantar la app: `pnpm dev` (web `:3650` + worker `:4400`). El **worker** es necesario para motor backend, suscripciones, broadcasting y firmas.
- Variables relevantes: `REPORT_PUBLIC_URL` (enlaces a destinatarios), `NEXT_PUBLIC_APP_URL` (llamadas internas del worker), `SMTP_*` (email), `WEBHOOK_SIGNING_SECRET`, `INTERNAL_API_SECRET`, `CHROMIUM_PATH` (Puppeteer), `MAX_PUBLIC_REPORTS_PER_HOUR`.
- Para firmas: inicializar las CAs en `/reports/admin/pki`. Para DocuSeal: credenciales de DocuSeal configuradas.

---

*Documento generado a partir del código actual del módulo. Si una pantalla difiere, el código (`apps/web/src/**/reports`, `apps/worker/src/jobs/report-*`, `packages/shared/src/reports`) es la fuente de verdad.*
