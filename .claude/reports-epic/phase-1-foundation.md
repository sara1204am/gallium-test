<!-- [RPT-EPIC] TAG: reports-module-rebuild | PHASE 1 — Fundamentos -->

# Fase 1 — Fundamentos: DB, Estructura, Políticas

> **Riesgo:** 🟡 MEDIO
> **Skill:** `/rpt-1-foundation`
> **Prerequisito:** Fase 0 completada. `pnpm typecheck && pnpm test` en verde.
> **Gate de salida:** `pnpm db:migrate` sin errores, `pnpm typecheck` pasa, estructura de carpetas creada.

---

## Objetivo

Crear la base sobre la que se construye todo el módulo: modelos Prisma, estructura de carpetas, políticas Casbin, variables de entorno documentadas, AGENTS.md del módulo y claves i18n raíz.

---

## Contenido extraído del brief

### §3 — Estructura de carpetas (mapeo real)

> El brief usa rutas abstractas; el mapeo real es:
> - `/app/reports/**` → `apps/web/src/app/(dashboard)/reports/**`
> - `/lib/reports/**` → `apps/web/src/server/reports/**` (server-only)
> - `/components/reports/**` → `apps/web/src/components/reports/**`
> - `/api/reports/**` → `apps/web/src/app/api/reports/**`
> - Colas → `apps/web/src/server/queues/`; Jobs → `apps/worker/src/jobs/`
> - Tipos compartidos → `packages/shared/src/types/`

**Árbol a crear en Fase 1** (carpetas vacías con `.gitkeep` o index.ts de barril):

```
apps/web/src/
  app/(dashboard)/reports/
    page.tsx                        ← Dashboard placeholder
    layout.tsx                      ← Layout con nav lateral
    templates/page.tsx              ← Placeholder
    designer/[id]/page.tsx          ← Placeholder
    marketplace/page.tsx            ← Placeholder
    generated/page.tsx              ← Placeholder
    admin/
      pki/page.tsx                  ← Placeholder
      monitor/page.tsx              ← Placeholder
  app/verify/[hash]/page.tsx        ← Placeholder
  app/public-reports/[slug]/page.tsx ← Placeholder
  app/api/reports/
    generate/route.ts               ← Placeholder 501
    status/[jobId]/route.ts         ← Placeholder 501
    download/[jobId]/route.ts       ← Placeholder 501
    verify/[hash]/route.ts          ← Placeholder 501
    v1/[slug]/route.ts              ← Placeholder 501
  server/reports/
    engine/                         ← Fase 2
    pki/                            ← Fase 2
    formula/                        ← Fase 2
    scheduler/                      ← Fase 5
    delivery/                       ← Fase 5
    queries/                        ← Fase 4 (whitelisted queries)
    AGENTS.md                       ← Crear ahora
  components/reports/
    designer/                       ← Fase 3
    data-builder/                   ← Fase 4
    viewer/                         ← Fase 5
    marketplace/                    ← Fase 6
    broadcasting/                   ← Fase 5
    subscription/                   ← Fase 5
    verify/                         ← Fase 7
  hooks/
    use-report.ts                   ← Fase 5
  lib/api/
    reports.ts                      ← Client fetcher (Fase 4)

apps/worker/src/jobs/
  report-generate.job.ts            ← Fase 2 (placeholder)
  report-broadcast.job.ts           ← Fase 5 (placeholder)

packages/shared/src/types/
  reports.ts                        ← Tipos compartidos (crear ahora)
```

### §4 — Esquema Prisma (modelos nuevos)

> **Convenciones del repo** (regla `prisma.md`):
> - IDs: `String @id @default(uuid()) @db.VarChar(50)`
> - Fechas: `createdAt DateTime @default(now()) @map("created_at") @db.Timestamp(0)`
> - `updatedAt Float` (epoch ms, convención legacy)
> - Soft delete: `softDelete Boolean? @default(false) @map("soft_delete")`
> - `snake_case` en DB vía `@map("...")`
> - Un `@@index` por columna en `where`

**Modelos a agregar en `apps/web/prisma/schema.prisma`:**

```prisma
// ── REPORTS MODULE ─────────────────────────────────────────────────────────

model ReportTemplate {
  id                String   @id @default(uuid()) @db.VarChar(50)
  name              String   @db.VarChar(200)
  description       String?  @db.Text
  slug              String   @unique @db.VarChar(100)
  category          String   @db.VarChar(50)
  tags              String[]
  version           String   @default("1.0") @db.VarChar(20)
  isPublic          Boolean  @default(false) @map("is_public")
  isPublished       Boolean  @default(false) @map("is_published")
  requiresSignature Boolean  @default(false) @map("requires_signature")
  signatureReason   String?  @map("signature_reason") @db.VarChar(200)
  engine            String   @default("auto") @db.VarChar(20)
  canvasJson        Json     @map("canvas_json")
  datasources       Json
  parameters        Json
  publicConfig      Json?    @map("public_config")
  thumbnail         String?  @db.VarChar(500)
  folderId          String?  @map("folder_id") @db.VarChar(50)
  ownerId           String   @map("owner_id") @db.VarChar(50)
  softDelete        Boolean? @default(false) @map("soft_delete")
  createdAt         DateTime @default(now()) @map("created_at") @db.Timestamp(0)
  updatedAt         Float    @map("updated_at")

  versions         ReportTemplateVersion[]
  generatedReports GeneratedReport[]

  @@index([ownerId])
  @@index([slug])
  @@index([isPublished])
  @@map("report_template_v2")
}

model ReportTemplateVersion {
  id         String   @id @default(uuid()) @db.VarChar(50)
  templateId String   @map("template_id") @db.VarChar(50)
  version    String   @db.VarChar(20)
  canvasJson Json     @map("canvas_json")
  changelog  String?  @db.Text
  createdBy  String   @map("created_by") @db.VarChar(50)
  createdAt  DateTime @default(now()) @map("created_at") @db.Timestamp(0)

  template ReportTemplate @relation(fields: [templateId], references: [id])

  @@index([templateId])
  @@map("report_template_version")
}

model GeneratedReport {
  id           String    @id @default(uuid()) @db.VarChar(50)
  templateId   String    @map("template_id") @db.VarChar(50)
  jobId        String?   @unique @map("job_id") @db.VarChar(100)
  status       String    @db.VarChar(20)
  params       Json
  output       String    @db.VarChar(10)
  engine       String    @db.VarChar(20)
  filePath     String?   @map("file_path") @db.VarChar(500)
  fileSize     Int?      @map("file_size")
  pageCount    Int?      @map("page_count")
  hash         String?   @unique @db.VarChar(64)
  signedAt     DateTime? @map("signed_at")
  signerUserId String?   @map("signer_user_id") @db.VarChar(50)
  errorMessage String?   @map("error_message") @db.Text
  requestedBy  String    @map("requested_by") @db.VarChar(50)
  isLocal      Boolean   @default(false) @map("is_local")
  expiresAt    DateTime? @map("expires_at")
  createdAt    DateTime  @default(now()) @map("created_at") @db.Timestamp(0)

  template ReportTemplate @relation(fields: [templateId], references: [id])

  @@index([templateId])
  @@index([requestedBy])
  @@index([status])
  @@map("generated_report")
}

model PkiCertificate {
  id                  String   @id @default(uuid()) @db.VarChar(50)
  type                String   @db.VarChar(20)
  commonName          String   @map("common_name") @db.VarChar(200)
  certificate         String   @db.Text
  encryptedPrivateKey String   @map("encrypted_private_key") @db.Text
  serialNumber        String   @unique @map("serial_number") @db.VarChar(100)
  validFrom           DateTime @map("valid_from")
  validTo             DateTime @map("valid_to")
  status              String   @default("ACTIVE") @db.VarChar(20)

  @@index([status])
  @@map("pki_certificate")
}

model UserCertificate {
  id               String    @id @default(uuid()) @db.VarChar(50)
  userId           String    @map("user_id") @db.VarChar(50)
  certificate      String    @db.Text
  p12Bundle        Bytes     @map("p12_bundle")
  serialNumber     String    @unique @map("serial_number") @db.VarChar(100)
  validFrom        DateTime  @map("valid_from")
  validTo          DateTime  @map("valid_to")
  status           String    @default("ACTIVE") @db.VarChar(20)
  revokedAt        DateTime? @map("revoked_at")
  revocationReason String?   @map("revocation_reason") @db.VarChar(200)

  @@index([userId])
  @@index([status])
  @@map("user_certificate")
}

model RevokedCertificate {
  id           String   @id @default(uuid()) @db.VarChar(50)
  serialNumber String   @unique @map("serial_number") @db.VarChar(100)
  revokedAt    DateTime @map("revoked_at")
  reason       String   @db.VarChar(200)

  @@map("revoked_certificate")
}

model SignatureAuditLog {
  id                String   @id @default(uuid()) @db.VarChar(50)
  userId            String   @map("user_id") @db.VarChar(50)
  generatedReportId String   @map("generated_report_id") @db.VarChar(50)
  documentHash      String   @map("document_hash") @db.VarChar(64)
  certificateSerial String   @map("certificate_serial") @db.VarChar(100)
  signedAt          DateTime @default(now()) @map("signed_at") @db.Timestamp(0)
  reason            String   @db.VarChar(200)

  @@index([userId])
  @@index([generatedReportId])
  @@map("signature_audit_log")
}

model ReportSubscription {
  id           String    @id @default(uuid()) @db.VarChar(50)
  name         String    @db.VarChar(200)
  templateId   String    @map("template_id") @db.VarChar(50)
  userId       String    @map("user_id") @db.VarChar(50)
  cronExpr     String    @map("cron_expr") @db.VarChar(100)
  timezone     String    @default("America/La_Paz") @db.VarChar(50)
  params       Json
  delivery     Json
  status       String    @default("ACTIVE") @db.VarChar(20)
  runAsService Boolean   @default(false) @map("run_as_service")
  startsAt     DateTime  @default(now()) @map("starts_at")
  expiresAt    DateTime? @map("expires_at")
  lastRunAt    DateTime? @map("last_run_at")
  nextRunAt    DateTime? @map("next_run_at")
  createdAt    DateTime  @default(now()) @map("created_at") @db.Timestamp(0)

  executions SubscriptionExecution[]

  @@index([userId])
  @@index([status])
  @@map("report_subscription")
}

model SubscriptionExecution {
  id             String   @id @default(uuid()) @db.VarChar(50)
  subscriptionId String   @map("subscription_id") @db.VarChar(50)
  status         String   @db.VarChar(20)
  generatedId    String?  @map("generated_id") @db.VarChar(50)
  errorMessage   String?  @map("error_message") @db.Text
  executedAt     DateTime @default(now()) @map("executed_at") @db.Timestamp(0)

  subscription ReportSubscription @relation(fields: [subscriptionId], references: [id])

  @@index([subscriptionId])
  @@map("subscription_execution")
}

model Broadcasting {
  id           String    @id @default(uuid()) @db.VarChar(50)
  name         String    @db.VarChar(200)
  templateId   String    @map("template_id") @db.VarChar(50)
  requestedBy  String    @map("requested_by") @db.VarChar(50)
  sharedParams Json      @map("shared_params")
  delivery     Json
  status       String    @default("pending") @db.VarChar(20)
  totalCount   Int       @map("total_count")
  sentCount    Int       @default(0) @map("sent_count")
  failedCount  Int       @default(0) @map("failed_count")
  startedAt    DateTime? @map("started_at")
  completedAt  DateTime? @map("completed_at")
  createdAt    DateTime  @default(now()) @map("created_at") @db.Timestamp(0)

  recipients BroadcastRecipient[]

  @@index([requestedBy])
  @@index([status])
  @@map("broadcasting")
}

model BroadcastRecipient {
  id             String    @id @default(uuid()) @db.VarChar(50)
  broadcastingId String    @map("broadcasting_id") @db.VarChar(50)
  externalId     String    @map("external_id") @db.VarChar(50)
  name           String    @db.VarChar(200)
  email          String?   @db.VarChar(200)
  extraParams    Json?     @map("extra_params")
  status         String    @default("pending") @db.VarChar(20)
  generatedId    String?   @map("generated_id") @db.VarChar(50)
  errorMessage   String?   @map("error_message") @db.Text
  processedAt    DateTime? @map("processed_at")

  broadcasting Broadcasting @relation(fields: [broadcastingId], references: [id])

  @@index([broadcastingId])
  @@index([status])
  @@map("broadcast_recipient")
}

model ReportApiKey {
  id           String    @id @default(uuid()) @db.VarChar(50)
  name         String    @db.VarChar(100)
  keyHash      String    @unique @map("key_hash") @db.VarChar(100)
  prefix       String    @db.VarChar(10)
  allowedSlugs String[]  @map("allowed_slugs")
  rateLimit    Int       @default(60) @map("rate_limit")
  ownerId      String    @map("owner_id") @db.VarChar(50)
  lastUsedAt   DateTime? @map("last_used_at")
  expiresAt    DateTime? @map("expires_at")
  createdAt    DateTime  @default(now()) @map("created_at") @db.Timestamp(0)

  @@index([ownerId])
  @@map("report_api_key")
}
```

### §14.1 — Políticas Casbin nuevas a agregar en `seed.ts`

```typescript
// Solo estas tuplas NUEVAS (las existentes report:* admin/write/read se conservan):
['role:editor', 'report:schedule',    'write'],
['role:admin',  'report:broadcast',   'write'],
['role:editor', 'report:marketplace', 'read' ],
['role:admin',  'report:publish',     'write'],
['role:admin',  'report:public',      'admin'],
['role:admin',  'report:pki',         'admin'],
['role:admin',  'report:apikey',      'admin'],
['role:admin',  'datasource:*',       'admin'],
```

### §21 — Variables de entorno nuevas

Agregar a `.env.example`:
```bash
# Reports Module — PKI
PKI_PASSPHRASE=                     # [nueva] Mínimo 32 caracteres
PKI_ORG_NAME=Mi Organización        # [nueva]
PKI_COUNTRY=BO                      # [nueva]
PKI_INITIALIZED=false               # [nueva]

# Reports Module — Runtime
REPORT_VERIFY_BASE_URL=https://mi-sistema.org/verify  # [nueva]
REPORT_CACHE_TTL=3600               # [nueva]
MAX_PUBLIC_REPORTS_PER_HOUR=1000    # [nueva]
REPORT_JOB_TIMEOUT_MS=120000        # [nueva]
MAX_JOB_RETRIES=3                   # [nueva]
```

---

## Pasos de ejecución

### 1. Crear estructura de carpetas (placeholders)

Crear archivos `page.tsx` con `export default function Page() { return <div>Próximamente</div>; }` para:
- `(dashboard)/reports/page.tsx`
- `(dashboard)/reports/templates/page.tsx`
- `(dashboard)/reports/designer/[id]/page.tsx`
- `(dashboard)/reports/marketplace/page.tsx`
- `(dashboard)/reports/generated/page.tsx`
- `(dashboard)/reports/admin/pki/page.tsx`
- `(dashboard)/reports/admin/monitor/page.tsx`
- `verify/[hash]/page.tsx`
- `public-reports/[slug]/page.tsx`

Crear route handlers placeholder (retornan 501) para todos los endpoints en `api/reports/`.

### 2. Agregar modelos Prisma

> **Agente correcto:** `agent.prisma` → **Opus 4.7** (el orchestration-config lo clasifica Opus por el blast radius: 54 migraciones de historia, repositorios en cascada). Usar conversación Opus para este paso.

Añadir los modelos de §4 al final de `schema.prisma`. Seguir el skill `add-prisma-migration` del repo.

```bash
pnpm --filter @ga10/web prisma migrate dev --name add_reports_module_v2
```

### 3. Tipos compartidos

> **Agente correcto:** `agent.contracts` → **Opus 4.7** (el orchestration-config lo clasifica así porque `packages/shared/src/types/` tiene fan-out muy alto — un cambio ahí cascadea en 15+ archivos de 3 apps). Usar conversación Opus para este paso, no Sonnet.

Agregar `packages/shared/src/types/reports.ts` (nuevo archivo en el directorio existente):
- `CanvasState`, `CanvasPage`, `CanvasElement`, `ElementType`, `ElementStyle`
- `Datasource`, `DatasourceType`, `ParameterDef`
- `ReportOutput = 'pdf' | 'docx' | 'preview'`
- `ReportEngine = 'auto' | 'frontend' | 'backend'`
- `ReportStatus = 'pending' | 'processing' | 'done' | 'failed'`
- Exportar desde `packages/shared/src/types/index.ts` (ya existe)

### 4. Agregar políticas Casbin

En `apps/web/prisma/seed.ts`, agregar las 8 tuplas del §14.1.

```bash
pnpm db:seed
```

### 5. AGENTS.md del módulo servidor

Crear `apps/web/src/server/reports/AGENTS.md` con descripción del módulo, reglas de import y estructura de subdirectorios.

### 6. i18n — claves raíz

> **Agente correcto:** `agent.i18n` → **Haiku** (fan-out mecánico a 7 idiomas, orchestration-config lo clasifica haiku). Usar skill `add-translation-key` directamente.

Agregar a `messages/es.json` (y los 6 idiomas restantes — en, fr, de, it, pt, ar — via skill `add-translation-key`):
```json
{
  "reports": {
    "title": "Reportes",
    "templates": { "title": "Plantillas" },
    "designer": { "title": "Editor de reportes" },
    "generated": { "title": "Historial de generados" },
    "marketplace": { "title": "Marketplace" },
    "admin": { "pki": { "title": "Panel PKI" } },
    "examples": {
      "factSheet": { "action": "Descargar ficha" },
      "roster": { "action": "Exportar listado" },
      "certificate": { "action": "Descargar constancia" }
    }
  }
}
```

### 7. Variables de entorno

> **Agente correcto:** `agent.infra-ops` → **Haiku** (archivos de config pequeños y acotados). Editar directamente `.env.example`.

Agregar las vars del §21 al `.env.example` del repo.

### 8. Registrar el nuevo módulo en orchestration-config

```bash
# Ejecutar después de crear la estructura de carpetas
pnpm orchestration:generate
```

Esto actualiza `orchestration-config.md` para que el nuevo `apps/web/src/server/reports/` y `apps/web/src/components/reports/` aparezcan con el tier correcto. Si el heurístico lo clasifica mal, agregar `orchestration:` frontmatter al AGENTS.md del módulo.

### 9. Gate de salida

```bash
pnpm typecheck && pnpm test
pnpm orchestration:check   # verifica que orchestration-config.md no está stale
```

---

## Dependencias npm nuevas a instalar

```bash
# En apps/web:
pnpm --filter @ga10/web add formula.js pdf-lib node-forge @signpdf/signpdf @signpdf/placeholder-pdf-lib docx date-fns date-fns-tz

# Verificar que ya están (no reinstalar):
# @dnd-kit/core, @react-pdf/renderer, chart.js, html2canvas, bullmq, @aws-sdk/client-s3, nodemailer, qrcode, rate-limiter-flexible
```

---

## Artefactos generados

- Migración Prisma `add_reports_module_v2`
- 13 modelos nuevos en `schema.prisma`
- Estructura de carpetas placeholder
- Tipos compartidos en `packages/shared/src/types/reports.ts`
- Políticas Casbin actualizadas en `seed.ts`
- AGENTS.md del módulo
- Claves i18n raíz (7 idiomas)
- Vars de entorno documentadas
