# Firma Digital Externa Asíncrona con DocuSeal en el Módulo de Reportes

**Fecha:** 2026-06-04
**Branch base:** `feat/reports-development`
**Estado:** Diseño aprobado — listo para plan de implementación
**Autor:** Sara (con asistencia de Claude Code)

---

## 1. Objetivo

Integrar un flujo de **firma digital externa asíncrona** vía **DocuSeal** en el módulo de
reportes de Gallium-10. Cuando una plantilla de reporte tenga activada la opción
**"Requiere Firma Digital (DocuSeal)"**, al generar un reporte el backend renderizará el PDF
final, lo almacenará en el DMS y, de forma automática, creará una solicitud de firma en
DocuSeal. El frontend mostrará al usuario un modal con el iframe/enlace de firma. Al
completarse, un webhook asíncrono notificará al backend, que recuperará el PDF firmado, lo
versionará en el DMS, registrará metadatos y actualizará el estado. El sistema permitirá
consultar el estado de la firma (`pending` / `signed` / `failed` / `declined` / `expired`) en
tiempo real.

La lógica de servidor se construye **toda en el monorepo `gallium-10`**, tomando como
**referencia de portado** el backend `D:\Tutator\zn45-backend-demo` (que usa `@docuseal/api`)
y el frontend Angular `D:\Tutator\zn45-frontend-demo` (modal `zn45-docuseal-log-modal`).

### Nota de alcance — independencia de `SignatureElement`

El componente `SignatureElement` del diseñador
(`apps/web/src/components/reports/designer/elements/SignatureElement.tsx`) **NO se toca**.
Sigue siendo únicamente un marcador visual para firmas manuales / impresas / referencias
dentro del PDF, **sin participar** en el flujo DocuSeal. La firma digital DocuSeal se activa
exclusivamente mediante el flag de plantilla descrito abajo.

---

## 2. Decisiones de diseño (aprobadas)

| # | Decisión | Elección |
|---|---|---|
| A | Convivencia con la firma PKI interna existente (`requiresSignature`) | **Solo DocuSeal, aparte.** Se deja el PKI interno intacto; DocuSeal es un mecanismo totalmente separado (flag + modelo nuevos). |
| B | Quién es el firmante (submitter) | **El usuario que genera** el reporte (email/nombre de su perfil). |
| C | Dónde se configura el flag DocuSeal | **Ajuste a nivel plantilla**, toggle único en el panel de configuración del diseñador. |
| D | Mecanismo de estado en vivo | **WebSocket existente + fallback polling.** |
| Enfoque | Cómo modelar/disparar la firma | **Enfoque A:** integrado en el worker + modelo dedicado `ReportSignature`, con resiliencia (try/catch + no tumbar el PDF si DocuSeal falla). |

---

## 3. Referencia de portado (zn45)

**Backend (`D:\Tutator\zn45-backend-demo\src\routes\docuseal\index.ts`):**
- Dependencia: `@docuseal/api` (`^1.0.20`).
- Config: `docuseal.configure({ key: DOCUSEAL_API_KEY, url: DOCUSEAL_URL })`. Header de auth real: `X-Auth-Token`.
- Crear submission: `docuseal.createSubmissionFromPdf({ name, documents:[{name, file: pdfBase64}], send_email:false, submitters:[{email, name}], completed_redirect_url })`.
- Respuesta usada: `submission.id` y `get(submission, "submitters[0].embed_src")`.
- Webhook `POST /docuseal/sign-completed`: evento `submission.completed`; descarga `data.documents[0].url` (PDF firmado) y `data.audit_log_url` (audit log); persiste rutas + `submissionLog`.
- Persistencia: modelo Prisma `docuseal_log` (genérico `model`/`modelId`).
- ⚠️ El webhook de zn45 **no valida firma** — en gallium se añade **validación HMAC**.

**Frontend (`D:\Tutator\zn45-frontend-demo\...\zn45-docuseal-log-modal\`):** modal Angular con
iframe/enlace de firma, polling cada 5s, tabla de historial con descargas. Se reimplementa en
**React/PrimeReact** (gallium no es Angular); se reutilizan los **contratos**, no el código.

---

## 4. Modelo de datos

### 4.1 Nuevo modelo `ReportSignature` (tabla `report_signature`)

Relación **1:1** con `GeneratedReport`.

| Campo | Tipo | Notas |
|---|---|---|
| `id` | uuid | PK |
| `generatedReportId` | string, **unique**, FK→GeneratedReport | acoplamiento 1:1 |
| `templateId` | string, FK, index | conveniencia/consulta |
| `provider` | string, default `'docuseal'` | extensible a futuro |
| `submissionId` | string, **unique** | id DocuSeal (numérico → string) |
| `submitterEmail` | string | usuario que generó |
| `submitterName` | string | usuario que generó |
| `signUrl` | text | `submitters[0].embed_src` |
| `status` | string, default `'pending'` | `pending\|signed\|failed\|declined\|expired` |
| `signedFilePath` | text? | clave MinIO del PDF firmado |
| `auditLogPath` | text? | clave MinIO del audit log |
| `signedHash` | string? | SHA256 del PDF firmado |
| `submissionLog` | Json? | payload completo del webhook |
| `errorMessage` | string? | causa de fallo |
| `createdBy` | string | userId firmante |
| `createdAt` | datetime, default now | |
| `updatedAt` | datetime, @updatedAt | |
| `completedAt` | datetime? | momento de `signed`/terminal |

**Índices:** `submissionId` (unique), `generatedReportId` (unique), `status`, `createdBy`.

### 4.2 Flag en `ReportTemplate` (`report_template_v2`)

Nueva columna `requiresDocusealSignature Boolean @default(false)`. **No se modifica**
`requiresSignature` (PKI), ni `signatureReason`, ni `verifyMode`.

### 4.3 Migración Prisma

Usar la skill `add-prisma-migration`. Cambio puramente aditivo (nueva tabla + nueva columna
con default) → sin riesgo de pérdida de datos.

---

## 5. Selección de motor

Extender `apps/web/src/server/reports/engine/engine-selector.ts`: si
`requiresDocusealSignature === true` → forzar motor **backend** (la firma requiere el PDF
renderizado en servidor), de forma análoga a como el flag PKI ya fuerza backend.

---

## 6. Flujo del worker (`apps/worker/src/jobs/report-generate.job.ts`)

Tras el camino actual (render PDF → guardar en MinIO `reports/{generatedReportId}.pdf` →
`GeneratedReport.status='done'`), **si `template.requiresDocusealSignature`**:

1. Resolver firmante: `email` / `firstName lastName` del perfil del `userId` del job.
2. PDF recién renderizado → base64.
3. `createSubmissionFromPdf({ name, documents:[{name, file: base64}], send_email:false, submitters:[{email, name}], completed_redirect_url })`.
4. Extraer `submissionId` y `signUrl = submitters[0].embed_src`.
5. Crear `ReportSignature` con `status='pending'`.
6. Emitir WS `report:signature` a `user:{userId}` con `{ generatedReportId, signUrl, status:'pending' }`.
7. **Todo dentro de try/catch:** si DocuSeal falla → crear/actualizar `ReportSignature.status='failed'` + `errorMessage`, emitir WS, pero **el PDF ya está guardado y el reporte sigue `done`**. La firma nunca tumba la generación.

El `completed_redirect_url` se arma con `NEXT_PUBLIC_APP_URL` → `/{locale}/reports/signature-completed`.

---

## 7. Módulo de servidor nuevo

`apps/web/src/server/reports/docuseal/`:

- **`client.ts`** — envuelve `@docuseal/api`: `configure()` + `createSubmissionFromPdf()`. Lee `DOCUSEAL_API_KEY`, `DOCUSEAL_URL` desde `env.ts`.
- **`service.ts`** — orquestación:
  - `createSignatureForReport(generatedReportId, userId)` (invocado por el worker).
  - `handleWebhook(payload)` — descarga firmado + audit log, sube a MinIO, actualiza estado, emite WS. Idempotente por `submissionId`.
  - `getSignatureStatus(generatedReportId)` — para carga inicial y polling.
- **`webhook-verify.ts`** — validación HMAC del webhook con `DOCUSEAL_WEBHOOK_SECRET`. (El header/algoritmo exacto de DocuSeal se confirma contra su documentación durante la implementación; por defecto HMAC-SHA256 del raw body.)

Registrar el nuevo directorio en `apps/web/src/server/reports/AGENTS.md`.

---

## 8. Endpoints API

### 8.1 `POST /api/reports/docuseal/webhook` (público, HMAC-validado)
- Valida HMAC; si inválido → **401**.
- Maneja `submission.completed` (y `declined` / `expired`).
- Descarga `data.documents[0].url` (PDF firmado) y `data.audit_log_url` (audit log) vía HTTPS (validando content-type `application/pdf` / `octet-stream`, como zn45).
- Sube a MinIO: `reports/{generatedReportId}.signed.pdf` y `reports/{generatedReportId}.audit.pdf`.
- Actualiza `ReportSignature`: `status='signed'`, `completedAt`, `signedFilePath`, `auditLogPath`, `signedHash` (SHA256), `submissionLog`.
- Emite WS `report:signature` con el estado nuevo.
- **Idempotente:** si ya está `signed`, no-op.

### 8.2 `GET /api/reports/[generatedReportId]/signature` (autenticado)
- Permisos de lectura de reportes existentes (Casbin).
- Devuelve `{ status, signUrl, signedDownloadUrl?, auditDownloadUrl? }` con URLs **presignadas** de MinIO.
- Usado para carga inicial del modal y **fallback polling**.

### 8.3 Página `/[locale]/reports/signature-completed`
- Landing del `completed_redirect_url`. Cierra la ventana / muestra éxito. El estado real lo
  confirma el webhook + WS/polling (no se confía en el redirect para marcar firmado).

---

## 9. Frontend

- **`apps/web/src/components/reports/docuseal/DocusealSignatureModal.tsx`** (PrimeReact `Dialog`):
  - Muestra `iframe` con `signUrl` (o enlace "Abrir para firmar" como alternativa).
  - Se suscribe al **WebSocket** (`report:signature`) para el estado.
  - **Fallback polling cada 5s** a `GET /api/reports/[id]/signature` si la conexión WS cae.
  - En `signed`: éxito + botones de descarga (PDF firmado + audit log).
  - En `failed` / `declined` / `expired`: mensaje claro y opción de reintentar (regenerar).
- **Integración en `ReportViewer` / `useReport`**
  (`apps/web/src/components/reports/viewer/`): cuando la generación termina y el resultado
  trae firma `pending` + `signUrl`, abre/ofrece el modal.
- **Config de plantilla**: toggle **"Requiere Firma Digital (DocuSeal)"** en el panel de
  configuración del diseñador → persiste `requiresDocusealSignature` (único por plantilla).
- **i18n**: claves `reports.docuseal.*` en `apps/web/messages/en.json` + `pnpm i18n:sync` a
  los 7 idiomas (`en, es, fr, pt, ar, de, it`).

---

## 10. Almacenamiento / versionado en DMS

- Original sin firmar: `reports/{generatedReportId}.pdf` (intacto).
- PDF firmado: `reports/{generatedReportId}.signed.pdf` (clave nueva, **no** sobrescribe).
- Audit log: `reports/{generatedReportId}.audit.pdf`.
- `ReportSignature` guarda ambas claves; el firmado es el artefacto certificado.
- Storage vía el servicio MinIO existente (`apps/web/src/server/storage/storage.ts`).

---

## 11. Configuración / Variables de entorno

Agregar a `.env.example` y `apps/web/src/server/env.ts`:

| Var | Descripción | Default |
|---|---|---|
| `DOCUSEAL_API_KEY` | API key de DocuSeal (header `X-Auth-Token`) | — (requerido) |
| `DOCUSEAL_URL` | Base URL de la API | `https://api.docuseal.com` |
| `DOCUSEAL_WEBHOOK_SECRET` | Secreto para validación HMAC del webhook | — (requerido) |
| `NEXT_PUBLIC_APP_URL` | Para construir `completed_redirect_url` | (ya existe) |

**Nota dev:** el webhook requiere una URL pública alcanzable por DocuSeal; en desarrollo usar
un túnel (p. ej. ngrok/cloudflared). Documentar en el README del módulo.

---

## 12. Manejo de errores y estados

Ciclo de vida del estado: `none` → `pending` (submission creado) → `signed | failed | declined | expired`.

- Fallo al crear submission en el worker → `ReportSignature.failed`, PDF intacto y disponible.
- Fallo de descarga en el webhook → conserva estado, loguea, permite reintento (idempotente por `submissionId`).
- HMAC inválido → 401.
- Webhook de un submission ya `signed` → no-op.

---

## 13. Dependencias

- Agregar `@docuseal/api` a `apps/web` (y/o `apps/worker` según dónde corra `createSubmissionFromPdf`; la creación del submission ocurre en el worker → instalar donde se ejecute el job).

---

## 14. Testing

- **Unit:** mapeo del `client` (payload/respuesta), verificación HMAC (`webhook-verify`), transiciones de estado del `service`.
- **Integración:** handler del webhook con payload DocuSeal mockeado + MinIO (subida y actualización de estado); flujo de generación que deja firma `pending`.
- **E2E (Playwright, route-mocked** como los e2e de reportes existentes**):** plantilla con flag → generar → aparece modal con iframe → simular webhook → modal muestra firmado + descarga (PDF + audit log).

---

## 15. Archivos afectados (resumen)

**Nuevos:**
- `apps/web/prisma/schema.prisma` → modelo `ReportSignature` + columna en `ReportTemplate` (+ migración).
- `apps/web/src/server/reports/docuseal/{client,service,webhook-verify}.ts`
- `apps/web/src/app/api/reports/docuseal/webhook/route.ts`
- `apps/web/src/app/api/reports/[generatedReportId]/signature/route.ts`
- `apps/web/src/app/[locale]/reports/signature-completed/page.tsx`
- `apps/web/src/components/reports/docuseal/DocusealSignatureModal.tsx`

**Modificados:**
- `apps/worker/src/jobs/report-generate.job.ts` (paso DocuSeal post-render)
- `apps/web/src/server/reports/engine/engine-selector.ts` (forzar backend)
- `apps/web/src/components/reports/viewer/*` (abrir modal) + config de plantilla (toggle)
- `apps/web/messages/en.json` (+ sync) — claves `reports.docuseal.*`
- `apps/web/src/server/env.ts` + `.env.example`
- `apps/web/src/server/reports/AGENTS.md`

**Intacto (explícito):** `apps/web/src/components/reports/designer/elements/SignatureElement.tsx`
y el flujo PKI interno (`requiresSignature`, `/api/reports/internal/sign`, `server/reports/pki/*`).

---

## 16. Fuera de alcance

- No se modifica el flujo de firma PKI interna existente.
- No se añade firma DocuSeal a entidades fuera de reportes (el modelo es reports-específico;
  la generalización tipo `docuseal_log` de zn45 se descarta a favor del modelo tipado).
- No se implementa envío de email por DocuSeal (`send_email:false`); la notificación al
  firmante es vía el modal in-app.
