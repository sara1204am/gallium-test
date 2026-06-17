---
description: "[RPT-EPIC] Scaffolding inicial del módulo de reportes: Prisma schema, estructura de carpetas, Casbin, i18n raíz, ENV vars. Lee .claude/reports-epic/phase-1-foundation.md."
epic: reports-module-rebuild
---

# [RPT-EPIC] rpt-1-foundation — Fundamentos del módulo de reportes

> **BORRAR este archivo cuando termine la épica.**
> **Plan detallado:** `.claude/reports-epic/phase-1-foundation.md`

## Inputs

- Fase 0 completada (`pnpm typecheck && pnpm test` en verde).

## Steps

1. **Instalar dependencias net-new** en `apps/web`:
   ```bash
   pnpm --filter @ga10/web add formula.js pdf-lib node-forge @signpdf/signpdf @signpdf/placeholder-pdf-lib docx date-fns date-fns-tz
   ```

2. **Crear estructura de carpetas** (placeholders):
   - `apps/web/src/app/(dashboard)/reports/layout.tsx` — layout con nav lateral
   - `apps/web/src/app/(dashboard)/reports/page.tsx` — dashboard placeholder
   - `apps/web/src/app/(dashboard)/reports/templates/page.tsx`
   - `apps/web/src/app/(dashboard)/reports/designer/[id]/page.tsx`
   - `apps/web/src/app/(dashboard)/reports/marketplace/page.tsx`
   - `apps/web/src/app/(dashboard)/reports/generated/page.tsx`
   - `apps/web/src/app/(dashboard)/reports/admin/pki/page.tsx`
   - `apps/web/src/app/(dashboard)/reports/admin/monitor/page.tsx`
   - `apps/web/src/app/verify/[hash]/page.tsx` — placeholder
   - `apps/web/src/app/public-reports/[slug]/page.tsx` — placeholder
   - `apps/web/src/app/api/reports/generate/route.ts` — 501
   - `apps/web/src/app/api/reports/status/[jobId]/route.ts` — 501
   - `apps/web/src/app/api/reports/download/[jobId]/route.ts` — 501
   - `apps/web/src/app/api/reports/verify/[hash]/route.ts` — 501
   - `apps/web/src/app/api/reports/v1/[slug]/route.ts` — 501
   - `apps/web/src/server/reports/{engine,pki,formula,scheduler,delivery,queries}/` — dirs vacíos
   - `apps/web/src/components/reports/{designer,data-builder,viewer,marketplace,broadcasting,subscription,verify}/`
   - `apps/web/src/lib/api/reports.ts` — client fetcher placeholder
   - `apps/web/src/hooks/use-report.ts` — placeholder
   - `apps/worker/src/jobs/report-generate.job.ts` — placeholder (Fase 2 lo reemplaza)
   - `apps/worker/src/jobs/report-broadcast.job.ts` — placeholder (Fase 5 lo reemplaza)
   
3. **Tipos compartidos** en `packages/shared/src/types/reports.ts`:
   > ⚠️ **Usar conversación Opus 4.7 (`agent.contracts`)** — fan-out muy alto, un error ahí cascadea en 3 apps.
   - `CanvasState`, `CanvasPage`, `CanvasElement`, `ElementType`, `ElementStyle`
   - `Datasource`, `DatasourceType`, `ParameterDef`
   - `ReportOutput = 'pdf' | 'docx' | 'preview'`
   - `ReportEngine = 'auto' | 'frontend' | 'backend'`
   - `ReportStatus = 'pending' | 'processing' | 'done' | 'failed'`
   - Exportar desde `packages/shared/src/types/index.ts` (ya existe, agregar re-export)

4. **Agregar modelos Prisma** (esquema completo en `phase-1-foundation.md` §4):
   > ⚠️ **Usar conversación Opus 4.7 (`agent.prisma`)** — blast radius alto, 54 migraciones de historia.
   - 13 modelos: `ReportTemplate`, `ReportTemplateVersion`, `GeneratedReport`, `PkiCertificate`, `UserCertificate`, `RevokedCertificate`, `SignatureAuditLog`, `ReportSubscription`, `SubscriptionExecution`, `Broadcasting`, `BroadcastRecipient`, `ReportApiKey`
   - Seguir skill `add-prisma-migration` del repo
   - Seguir convenciones: `uuid()` IDs, `snake_case` en DB, `updatedAt Float`, `@@index` por columna de where
   ```bash
   pnpm --filter @ga10/web prisma migrate dev --name add_reports_module_v2
   ```

5. **Políticas Casbin** en `apps/web/prisma/seed.ts` — agregar las 8 tuplas del §14.1:
   ```bash
   pnpm db:seed
   ```

6. **AGENTS.md del módulo** en `apps/web/src/server/reports/AGENTS.md` — usar skill `new-agents-md`.

7. **i18n raíz** — usar skill `add-translation-key` para:
   - `reports.title`, `reports.templates.title`, `reports.designer.title`
   - `reports.generated.title`, `reports.marketplace.title`
   - `reports.examples.factSheet.action`, `reports.examples.roster.action`, `reports.examples.certificate.action`

8. **Variables de entorno** en `.env.example`:
   - `PKI_PASSPHRASE`, `PKI_ORG_NAME`, `PKI_COUNTRY`, `PKI_INITIALIZED`
   - `REPORT_VERIFY_BASE_URL`, `REPORT_CACHE_TTL`, `MAX_PUBLIC_REPORTS_PER_HOUR`
   - `REPORT_JOB_TIMEOUT_MS`, `MAX_JOB_RETRIES`

## Rules

- `prisma.md`, `server-layer.md`, `i18n.md`, `auth-acl.md`

8. **Registrar en orchestration-config**:
   ```bash
   pnpm orchestration:generate
   ```

## Validation

```bash
pnpm typecheck
pnpm db:seed
pnpm orchestration:check
```

- 13 modelos en schema, migración aplicada sin errores
- `packages/shared/src/types/reports.ts` sin errores de tipo
- Políticas Casbin insertadas correctamente
- `pnpm orchestration:check` no reporta stale
