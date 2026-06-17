<!-- [RPT-EPIC] TAG: reports-module-rebuild | PHASE 2 — Motor de Generación + PKI + Fórmulas -->

# Fase 2 — Motor de Generación, PKI y Fórmulas

> **Riesgo:** 🔴 ALTO — Sistema crítico con múltiples subsistemas complejos.
> **Skill:** `/rpt-2-engine`
> **Prerequisito:** Fase 1 completada. Modelos Prisma migrados.
> **Modelo recomendado:** Opus (complejidad alta, errores sutiles en PKI y async).
> **Gate de salida:** Tests unitarios de los 4 sub-sistemas pasan. PKI init ejecuta sin error.

> ⚠️ **Usar conversaciones separadas por sub-sistema** (ver §24.3 del brief). Esta fase tiene 4 subsistemas independientes que pueden desarrollarse en paralelo o en conversaciones separadas.

---

## Sub-agentes de esta fase

| Sub-agente | Prompt de inicio | Output |
|------------|-----------------|--------|
| `rpt-sub-frontend-engine` | "Implementá el frontend engine con @react-pdf/renderer que deserializa un CanvasState y renderiza cada tipo de elemento a un componente PDF" | `apps/web/src/server/reports/engine/frontend-engine.ts` + renderer por tipo |
| `rpt-sub-backend-engine` | "Implementá la queue BullMQ `report-generate` y el worker Puppeteer en apps/worker que toma un templateId+params, renderiza HTML, genera PDF y actualiza GeneratedReport" | queue + job + API routes |
| `rpt-sub-pki` | "Implementá el sistema PKI completo: Root CA, Intermediate CA, emisión de UserCertificate, firma de PDF con @signpdf/signpdf y verificación de cadena" | `apps/web/src/server/reports/pki/` |
| `rpt-sub-formula` | "Implementá el wrapper de formula.js que evalúa expresiones sobre un dataset, con funciones built-in de sistema y soporte para AI fields vía provider policy" | `apps/web/src/server/reports/formula/` |

---

## Contenido extraído del brief

### §5 — Motor de generación: decisión frontend vs backend

```typescript
// apps/web/src/server/reports/engine/engine-selector.ts

export type Engine = "frontend" | "backend";

interface ComplexityFactors {
  pageCount?: number;
  dataRowCount?: number;
  hasSubreports?: boolean;
  hasComplexCharts?: boolean;
  requiresSignature?: boolean;
  requestedEngine?: "auto" | "frontend" | "backend";
}

export function selectEngine(factors: ComplexityFactors): Engine {
  if (factors.requestedEngine && factors.requestedEngine !== "auto") {
    return factors.requestedEngine;
  }
  if (
    factors.requiresSignature ||
    (factors.pageCount ?? 0) > 5 ||
    (factors.dataRowCount ?? 0) > 500 ||
    factors.hasSubreports ||
    factors.hasComplexCharts
  ) {
    return "backend";
  }
  return "frontend";
}
```

### §5.1 — Frontend engine (@react-pdf)

Proceso:
1. Deserializar `canvasJson` → componentes React de `@react-pdf/renderer`
2. Resolver bindings con parámetros recibidos
3. Evaluar fórmulas y campos calculados con `formula.js`
4. Generar Blob PDF → descarga directa

**Limitación crítica:** `@react-pdf/renderer` NO puede renderizar HTML arbitrario. Cada `ElementType` necesita su componente PDF propio:

| Tipo elemento | Componente @react-pdf |
|---|---|
| `text` | `<Text>` con interpolación `{{campo}}` |
| `table` | `<View>` con rows, columnas como `<Text>` |
| `chart` | `html2canvas` captura → `<Image src={base64}>` |
| `qr` | `qrcode` genera PNG → `<Image>` |
| `signature` | `<View>` con área reservada |
| `page-number` | `<Text render={({ pageNumber, totalPages }) => ...}>` |
| `image` | `<Image src={url}>` |
| `shape` | `<View>` con border/background de style |
| `barcode` | Generar imagen con librería `bwip-js` o `jsbarcode` → `<Image>` |
| `conditional` | Evaluar `conditionalExpr` → renderizar/omitir children[] |
| `subreport` | ❌ **Backend-only** — lanzar `UnsupportedElementError` en frontend |

> ⚠️ El elemento `subreport` (§6.2 del brief) es **backend-only**: requiere renderizado recursivo de otra plantilla con Puppeteer. El frontend engine debe lanzar `UnsupportedElementError` si encuentra uno en el canvas.

### §5.2 — Backend engine (BullMQ + Puppeteer)

Flujo:
```
POST /api/reports/generate → queue.add('generate', data) → { jobId }
Worker:
  a. Carga plantilla + parámetros
  b. Resuelve datasources (fetch APIs, queries whitelisted)
  c. Renderiza HTML (mismo sistema de componentes, modo server)
  d. Puppeteer navega al HTML en endpoint interno
  e. Puppeteer genera PDF (flags: --no-sandbox, --disable-setuid-sandbox en Docker)
  f. Si requiresSignature → PKI signer
  g. Guarda en S3 (patrón presign de storage.ts)
  h. Actualiza GeneratedReport status=done + filePath
Frontend: polling a /api/reports/status/[jobId]
```

**Queue producer** (`apps/web/src/server/queues/report-generate.queue.ts`):

> **Patrón real del repo:** usar `bullmqConnection.connection` (no `redisConnection` directamente). Referencia: cualquier archivo en `apps/web/src/server/queues/*.queue.ts` (ej. `ocr.queue.ts`). El archivo `report-pdf.queue.ts` fue eliminado en Phase 0.

```typescript
import { Queue } from 'bullmq';
import { bullmqConnection } from '@/server/redis';  // ← patrón real del repo

export const reportGenerateQueue = new Queue('report-generate', {
  connection: bullmqConnection.connection,  // ← no redisConnection
  defaultJobOptions: {
    attempts: parseInt(process.env.MAX_JOB_RETRIES ?? '3'),
    backoff: { type: 'exponential', delay: 2000 },
    removeOnComplete: { age: 24 * 3600 },
    removeOnFail: { age: 7 * 86400 },
  },
});
```

**Worker job** (`apps/worker/src/jobs/report-generate.job.ts`):
- Importar desde `_templates/worker-job.template.ts`
- Concurrencia: `BULLMQ_CONCURRENCY` (ya existe)
- Timeout: `REPORT_JOB_TIMEOUT_MS`
- Progress: `job.updateProgress(percentage)` → WS hub existente en `apps/worker/src/ws/hub.ts`
  ```typescript
  // Patrón correcto del repo (raw ws, NO socket.io):
  hub.emit(`user:${userId}`, 'job:progress', { jobId: job.id, progress });
  hub.emit(`user:${userId}`, 'job:done', { jobId: job.id, result });
  ```

### §8 — Sistema PKI — Firmas digitales self-hosted

**Jerarquía de certificados:**
```
Root CA (RSA 4096-bit, 10 años, autofirmado)
  └── Intermediate CA (RSA 2048-bit, 5 años)
          └── User/System Certificate (RSA 2048-bit, 1 año)
```

**⚠️ Bug crítico de node-forge — LEER ANTES DE IMPLEMENTAR:**

```typescript
// ❌ FALLA silenciosamente (devuelve null sin error)
const privateKey = forge.pki.decryptRsaPrivateKey(encryptedPem, passphrase);

// ✅ CORRECTO: descifrar con crypto nativo, luego pasar a forge
const keyObject = crypto.createPrivateKey({
  key: encryptedPem,
  format: 'pem',
  passphrase: process.env.PKI_PASSPHRASE!,
});
const unencryptedPem = keyObject.export({ type: 'pkcs1', format: 'pem' }) as string;
const forgeKey = forge.pki.privateKeyFromPem(unencryptedPem);
```

**Flujo completo de firma** (ver §8.4 del brief para código completo):
1. Obtener `UserCertificate` activo del userId
2. Verificar no expirado y no revocado en `RevokedCertificate`
3. Agregar placeholder al PDF con `pdf-lib` + `@signpdf/placeholder-pdf-lib`
4. Firmar con P12Bundle del usuario vía `P12Signer` de `@signpdf/signpdf`
5. Calcular SHA-256 del PDF firmado → hash para QR
6. Guardar en `SignatureAuditLog`
7. Actualizar `GeneratedReport` con `hash`, `signedAt`, `signerUserId`

**Archivos PKI a crear:**
- `apps/web/src/server/reports/pki/root-ca.ts` — Init y custodia Root CA
- `apps/web/src/server/reports/pki/intermediate-ca.ts` — CA intermedia
- `apps/web/src/server/reports/pki/certificate.ts` — Emisión de certs
- `apps/web/src/server/reports/pki/signer.ts` — Firma PDFs (código en §8.4)
- `apps/web/src/server/reports/pki/verifier.ts` — Verificación de cadena
- `apps/web/src/server/reports/pki/revocation.ts` — CRL y revocación

**Script de inicialización:**
```bash
# Solo correr una vez. Luego PKI_INITIALIZED=true en .env
pnpm --filter @ga10/web tsx scripts/pki-init.ts
```

### §7.3 — Motor de fórmulas (formula.js)

```typescript
// apps/web/src/server/reports/formula/engine.ts
// Tres fuentes de cálculo:
// 1. Sistema built-in: COUNT, SUM, AVG sobre datasets (pre-resolver)
// 2. formula.js: SUMIF, DATEDIF, IFS (sandbox, NUNCA eval())
// 3. IA: AI.summarize(), AI.detect_anomaly() → provider policy

// ⚠️ SEGURIDAD CRÍTICA: NUNCA eval() con expresiones de usuario
// Usar el sandbox de formula.js exclusivamente
```

Funciones de sistema a implementar (`apps/web/src/server/reports/formula/functions.ts`):
- `{{currentUser.*}}` — usuario de sesión
- `{{currentDate}}` — fecha y hora de generación
- `{{reportId}}` — ID del GeneratedReport
- `{{reportHash}}` — SHA-256 para QR
- `{{verifyUrl}}` — base URL del verificador
- `{{page}}` / `{{totalPages}}` — paginación

### §2.2 — Engine DOCX

- `apps/web/src/server/reports/engine/docx-engine.ts`
- Librería: `docx@^9.x` (net-new, instalar en Fase 1)
- Sigue el mismo patrón de CanvasState → elementos DOCX
- Sin firma PKI (DOCX no soporta PKCS#7)

**Elementos soportados en DOCX** (subset del CanvasState):

| ElementType | Soporte DOCX |
|---|---|
| `text` | ✅ `Paragraph` + `TextRun` |
| `table` | ✅ `Table` + `TableRow` + `TableCell` |
| `image` | ✅ `ImageRun` (URL → Buffer) |
| `page-number` | ✅ `PageNumber` field |
| `chart` | ❌ No soportado — lanzar `UnsupportedElementError` |
| `qr` | ❌ No soportado — lanzar `UnsupportedElementError` |
| `signature` | ❌ No soportado (PKCS#7 solo PDF) |
| `shape` | ⚠️ Parcial — solo rect con borde via `borders` de TableCell |
| `subreport` | ❌ No soportado en Fase 2 |

---

## Pasos de ejecución

### Sub-agente 1: Engine selector + DOCX engine

```
# Prompt para Claude:
"Implementá el engine-selector en apps/web/src/server/reports/engine/engine-selector.ts
con la lógica del brief §5. Luego implementá el docx-engine.ts que convierte un CanvasState
en un documento DOCX usando la librería `docx`. TypeScript estricto, sin any."
```

### Sub-agente 2: Frontend engine

```
# Prompt para Claude:
"Implementá el frontend engine en apps/web/src/server/reports/engine/frontend-engine.ts.
Debe tomar un CanvasState + parámetros resueltos y retornar un Blob PDF usando @react-pdf/renderer.
Cada ElementType tiene su propio componente PDF. El tipo CanvasState está en packages/shared/src/types/reports.ts.
Incluir: text, table, chart (html2canvas→base64→Image), qr, signature (placeholder), page-number, image."
```

### Sub-agente 3: Backend engine (queue + job)

```
# Prompt para Claude:
"Implementá la queue BullMQ report-generate en apps/web/src/server/queues/report-generate.queue.ts
(patrón del queue existente en report-pdf.queue.ts viejo como referencia de conexión redis).
Implementá el worker job en apps/worker/src/jobs/report-generate.job.ts usando Puppeteer
(ya instalado en apps/worker). El job debe: resolver datasources, renderizar HTML con Next.js
renderToStaticMarkup, lanzar Puppeteer, generar PDF, subir a S3 (patrón storage.ts del worker),
actualizar GeneratedReport. Emitir progreso vía job.updateProgress()."
```

### Sub-agente 4: PKI completo

```
# Prompt para Claude (nueva conversación):
"Implementá el sistema PKI completo en apps/web/src/server/reports/pki/.
Archivos: root-ca.ts, intermediate-ca.ts, certificate.ts, signer.ts, verifier.ts, revocation.ts.
CRÍTICO: NO usar forge.pki.decryptRsaPrivateKey() — usar crypto.createPrivateKey() nativo.
Modelos Prisma: PkiCertificate, UserCertificate, RevokedCertificate, SignatureAuditLog.
Firma con @signpdf/signpdf + @signpdf/placeholder-pdf-lib + pdf-lib.
Incluir script scripts/pki-init.ts para inicialización one-shot del Root CA."
```

### Sub-agente 5: Motor de fórmulas

```
# Prompt para Claude:
"Implementá el wrapper de formula.js en apps/web/src/server/reports/formula/engine.ts.
Debe: 1) resolver variables de sistema (currentUser, currentDate, reportId, etc.)
2) evaluar expresiones formula.js en sandbox (NUNCA eval())
3) soportar AI fields: AI.summarize() y AI.detect_anomaly() vía provider policy en
src/server/ai/providers/policy.ts (patrón existente).
Incluir functions.ts con las variables de sistema y engine.ts con el evaluador."
```

### §7.4 + §22.2 — Validación dinámica de parámetros

**Obligatorio en la route generate.** Construir validador Zod desde la definición de la plantilla:

```typescript
// apps/web/src/server/reports/params-validator.ts
import { z } from 'zod';
import type { ParameterDef } from '@ga10/shared';

export function buildParamsValidator(paramDefs: ParameterDef[]): z.ZodSchema {
  const shape: Record<string, z.ZodType> = {};
  for (const param of paramDefs) {
    let schema: z.ZodType;
    switch (param.type) {
      case 'string':  schema = z.string().max(500); break;
      case 'number':  schema = z.number().finite(); break;
      case 'date':    schema = z.coerce.date(); break;
      case 'boolean': schema = z.boolean(); break;
      case 'enum':    schema = z.enum(param.options as [string, ...string[]]); break;
      default:        schema = z.unknown();
    }
    shape[param.name] = param.required ? schema : schema.optional();
  }
  return z.object(shape).strict(); // .strict() rechaza campos no declarados
}
```

### §9.1–9.2 — `useReport` hook y `ReportButton`

Implementar en esta fase (los placeholders ya existen en Phase 1):

**`apps/web/src/hooks/use-report.ts`** — wrappea fetch a `/api/reports/generate` + polling a `/api/reports/status/[jobId]`:
```typescript
// Contrato público: cualquier página puede usarlo con una línea
const { generate, status, progress, downloadUrl, error } = useReport({
  reportId: 'ficha-beneficiario',
  params: { beneficiaryId: id },
  output: 'pdf',
  engine: 'auto',
});
```

**`apps/web/src/components/reports/viewer/ReportButton.tsx`** — botón autocontenido con estado:
```tsx
<ReportButton
  reportId="certificado-pago"
  params={{ beneficiarioId: id }}
  label={t('reports.examples.certificate.action')}
  output="pdf"
  onGenerated={(url) => toast.success('PDF listo')}
/>
```

### API routes (después de los engines)

Implementar (no placeholder) en `apps/web/src/app/api/reports/`:
- `generate/route.ts` — POST: valida params con `buildParamsValidator`, encola job, retorna `{ jobId }`. Rate limit: 60/usuario/hora con `rate-limiter-flexible` + Redis.
- `status/[jobId]/route.ts` — GET: estado del job BullMQ (`waiting|active|completed|failed`)
- `download/[jobId]/route.ts` — GET: presigned URL de S3 (patrón de `library.service.ts`)

---

## Reglas críticas

- `server-layer.md`: engines solo en `src/server/reports/`, nunca importar de `src/lib/` o `src/components/`
- `security.md`: NUNCA `eval()` para fórmulas; sanitizar URLs de datasources (anti-SSRF):
  ```typescript
  // Patrón anti-SSRF para datasources de tipo rest-api:
  const FORBIDDEN = /^(localhost|127\.|10\.|172\.(1[6-9]|2\d|3[01])\.|192\.168\.)/i;
  function validateDatasourceUrl(url: string): void {
    const { hostname } = new URL(url);
    if (FORBIDDEN.test(hostname)) throw new Error('SSRF: datasource URL not allowed');
  }
  ```
- `worker.md`: jobs en `apps/worker/src/jobs/`, no en `apps/web/`
- PKI passphrase solo de `process.env.PKI_PASSPHRASE`, nunca hardcoded ni logueada
- El `p12Bundle` (bytes) nunca aparece en respuestas de API

---

## Gate de salida

```bash
# Tests unitarios (mocks de Prisma y Redis)
pnpm test -- apps/web/src/server/reports/engine/
pnpm test -- apps/web/src/server/reports/pki/
pnpm test -- apps/web/src/server/reports/formula/

# Typecheck
pnpm typecheck

# PKI init (con .env configurado)
pnpm --filter @ga10/web tsx scripts/pki-init.ts --dry-run
```
