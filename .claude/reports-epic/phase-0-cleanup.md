<!-- [RPT-EPIC] TAG: reports-module-rebuild | PHASE 0 — Limpieza del módulo legacy -->

# Fase 0 — Limpieza del Módulo de Reportes Legacy

> **Riesgo:** 🔴 ALTO — Operación irreversible. Ejecutar en rama dedicada: `git checkout -b feat/reports-epic-p0-cleanup`
> **Skill:** `/rpt-0-cleanup`
> **Prerequisito:** rama limpia, Docker corriendo, `pnpm typecheck` pasa en verde ANTES de empezar.
> **Gate de salida:** `pnpm typecheck && pnpm test` pasan sin errores tras el borrado.

---

## Objetivo

Eliminar el módulo de reportes actual (legacy) sin romper ningún otro módulo. Crear la migración de DROP Prisma. Dejar el repo en estado base listo para reconstruir.

---

## Contenido extraído del brief (§26)

### §26.1 — Inventario de borrado

**Modelos Prisma** (`apps/web/prisma/schema.prisma`):
- `report_template` → DROP
- `report_execution` → DROP
- `report_definition` → DROP
- `report_definition_h` → DROP
- `report_subreport` → DROP
- ⛔ **NO tocar:** `bug_report`

**Server** (`apps/web/src/server/`):
- `reports/**` — runner, definition.renderer, report-templates, reports.service, reportable-schema, queries/*
- `services/report-definition.service.ts`
- `ai/prompts/report-designer.ts`

**Componentes** (`apps/web/src/`):
- `components/report-designer/**`
- `lib/api/report-designer.ts` — ⚠️ VERIFICAR uso en form-engine antes de borrar
- `stories/ReportDesigner.stories.tsx`

**Rutas y páginas**:
- `app/(dashboard)/reports/**` — árbol completo
- `app/(dashboard)/reports-builder/**` — árbol completo
- `app/api/reports/**` — árbol completo

**Colas** (`apps/web/src/server/queues/`):
- `report.queue.ts`
- `report-pdf.queue.ts`
- `report-render-definition.queue.ts`
- `report-summary.queue.ts`
- ⛔ **NO tocar:** `bug-report-ai.queue.ts`

**Worker jobs** (`apps/worker/src/jobs/`):
- `report-pdf.job.ts`
- `report-render.job.ts`
- `report-render-definition.job.ts`
- `report-render-definition.job.test.ts` ← también el test
- `report-summary.job.ts`
- ⛔ **NO tocar:** `bug-report-ai.job.ts`

**Worker reports** (`apps/worker/src/reports/`) — árbol completo:
- `queries/beneficiary-list.ts`
- `queries/dms-stats.ts`
- `queries/office-list.ts`
- `queries/dynamic-query-builder.ts`
- `reportable-schema.ts`
- `runner.ts` ← el query whitelist del módulo legacy (distinto al whitelist nuevo que va en `apps/web/src/server/reports/queries/`)

**i18n** (`messages/*.json`):
- Claves `report*` del módulo de reportes
- ⛔ **NO borrar** claves `bugReport*` ni `bug_report*`

### §26.2 — Costuras a verificar antes de borrar

1. **Form-engine analytics.** Verificar si `apps/web/src/app/api/form-engine/analytics/[formId]/route.ts` importa `lib/api/report-designer.ts`. Si lo hace → preservar/reubicar ese import antes de borrar.

2. **Navegación.** `apps/web/src/components/AppShell/index.tsx` tiene dos entradas:
   - `{ href: '/reports', labelKey: 'reports', icon: 'pi pi-chart-bar' }` → cambiar href a `/reports` (futuro nuevo módulo, misma URL)
   - `{ href: '/reports-builder', labelKey: 'reportDesigner', icon: 'pi pi-palette' }` → cambiar href a `/reports/designer` (ruta nueva del módulo reconstruido)
   - **No quitar las entradas**, solo actualizar los hrefs para que apunten a las rutas futuras (pueden retornar 404 temporalmente hasta Fase 3).

3. **Colisión de nombres:**
   - `bug_report` (Prisma) → intacto
   - `bug-report-ai` (queue y job) → intactos

---

## Pasos de ejecución

### Pre-check (antes de tocar nada)

```bash
# 1. Verificar que typecheck pasa ANTES del borrado
pnpm typecheck 2>&1 | head -30

# 2. Verificar costura form-engine
grep -r "report-designer" apps/web/src/app/api/form-engine/ --include="*.ts"

# 3. Crear rama
git checkout -b feat/reports-epic-p0-cleanup
```

### Paso 1: Verificar form-engine y extraer si necesario

```bash
# Si hay dependencia, extraer el código necesario ANTES de borrar
# Buscar qué usa de report-designer.ts:
grep -n "report-designer" apps/web/src/app/api/form-engine/analytics/\[formId\]/route.ts
```

### Paso 2: Borrar archivos (en orden seguro)

```bash
# Worker jobs (primero para evitar imports rotos en worker)
rm apps/worker/src/jobs/report-pdf.job.ts
rm apps/worker/src/jobs/report-render.job.ts
rm apps/worker/src/jobs/report-render-definition.job.ts
rm apps/worker/src/jobs/report-render-definition.job.test.ts
rm apps/worker/src/jobs/report-summary.job.ts

# Worker reports (árbol completo del módulo legacy en el worker)
rm -rf apps/worker/src/reports/

# Colas
rm apps/web/src/server/queues/report.queue.ts
rm apps/web/src/server/queues/report-pdf.queue.ts
rm apps/web/src/server/queues/report-render-definition.queue.ts
rm apps/web/src/server/queues/report-summary.queue.ts

# Server reports
rm -rf apps/web/src/server/reports/

# Servicios y prompts aislados
rm -f apps/web/src/server/services/report-definition.service.ts
rm -f apps/web/src/server/ai/prompts/report-designer.ts

# Componentes
rm -rf apps/web/src/components/report-designer/
rm -f apps/web/src/stories/ReportDesigner.stories.tsx

# Client lib (solo si form-engine no lo usa — verificado en Paso 1)
rm -f apps/web/src/lib/api/report-designer.ts

# Páginas y rutas
rm -rf apps/web/src/app/\(dashboard\)/reports/
rm -rf apps/web/src/app/\(dashboard\)/reports-builder/
rm -rf apps/web/src/app/api/reports/
```

### Paso 3: Actualizar AppShell (cambio aditivo, no borrar entradas)

En `apps/web/src/components/AppShell/index.tsx`:
- Cambiar `/reports-builder` → `/reports/designer` (ruta futura)
- Mantener `/reports` igual (misma URL en el nuevo módulo)

### Paso 4: Borrar i18n (solo claves del módulo de reportes)

Buscar y eliminar en todos los `messages/*.json`:
- Claves que empiecen con `reports.` o `reportDesigner.` o `reportBuilder.`
- **NO tocar** claves `bugReport.*`

```bash
# Identificar claves afectadas en todos los archivos de messages
grep -rn '"report' messages/ --include="*.json" | grep -v '"bugReport'
```

### Paso 5: Migración Prisma de DROP

```bash
# Eliminar los modelos del schema.prisma (los 5 modelos listados en §26.1)
# Luego crear la migración:
pnpm --filter @ga10/web prisma migrate dev --name drop_legacy_reports_module
```

### Paso 6: Verificación final

```bash
# Fix de cualquier import colgante detectado por typecheck
pnpm typecheck

# Tests
pnpm test

# Si todo pasa — commit
git add -A
git commit -m "feat(reports): remove legacy reports module (Phase 0)"
```

---

## Qué NO se toca

- `apps/web/prisma/schema.prisma` → solo se eliminan los 5 modelos listados
- `apps/web/src/server/auth/acl.ts` → intacto
- `apps/web/prisma/seed.ts` → las políticas `report:*` existentes pueden quedar (serán reemplazadas en Fase 1)
- `apps/web/src/components/AppShell/index.tsx` → solo actualizar hrefs, no eliminar entradas
- Todo el módulo `beneficiaries`, `forms`, `library`, `dms`, `consent`, etc.

---

## Artefactos que genera esta fase

- Migración Prisma: `apps/web/prisma/migrations/YYYYMMDDHHMMSS_drop_legacy_reports_module/`
- AppShell actualizado con hrefs futuros
- Repo limpio sin refs al módulo legacy
