---
description: "[RPT-EPIC] Elimina el módulo de reportes legacy de forma segura. Lee .claude/reports-epic/phase-0-cleanup.md antes de ejecutar."
epic: reports-module-rebuild
---

# [RPT-EPIC] rpt-0-cleanup — Limpieza del módulo de reportes legacy

> **BORRAR este archivo cuando termine la épica.** Buscar `[RPT-EPIC]` en `.claude/` para encontrar todos.
> **Plan detallado:** `.claude/reports-epic/phase-0-cleanup.md`

## Pre-ejecución obligatoria

1. Leer `.claude/reports-epic/phase-0-cleanup.md` completo.
2. Verificar `pnpm typecheck` pasa ANTES de empezar.
3. Crear rama: `git checkout -b feat/reports-epic-p0-cleanup`.

## Inputs

- Confirmación explícita del usuario de que quiere proceder (operación destructiva).

## Steps

1. **Verificar costura form-engine** — buscar si `form-engine/analytics` importa `lib/api/report-designer.ts`. Si sí: extraer lo necesario antes de borrar.

2. **Borrar worker jobs** (primero):
   - `apps/worker/src/jobs/report-pdf.job.ts`
   - `apps/worker/src/jobs/report-render.job.ts`
   - `apps/worker/src/jobs/report-render-definition.job.ts`
   - `apps/worker/src/jobs/report-summary.job.ts`
   - ⛔ NO tocar: `bug-report-ai.job.ts`

3. **Borrar colas BullMQ**:
   - `apps/web/src/server/queues/report.queue.ts`
   - `apps/web/src/server/queues/report-pdf.queue.ts`
   - `apps/web/src/server/queues/report-render-definition.queue.ts`
   - `apps/web/src/server/queues/report-summary.queue.ts`
   - ⛔ NO tocar: `bug-report-ai.queue.ts`

4. **Borrar server**:
   - `apps/web/src/server/reports/**` (todo el árbol)
   - `apps/web/src/server/services/report-definition.service.ts`
   - `apps/web/src/server/ai/prompts/report-designer.ts`

5. **Borrar componentes y cliente**:
   - `apps/web/src/components/report-designer/**`
   - `apps/web/src/lib/api/report-designer.ts` (solo si form-engine no lo usa)
   - `apps/web/src/stories/ReportDesigner.stories.tsx`

6. **Borrar rutas y páginas**:
   - `apps/web/src/app/(dashboard)/reports/**`
   - `apps/web/src/app/(dashboard)/reports-builder/**`
   - `apps/web/src/app/api/reports/**`

7. **Actualizar AppShell** (`apps/web/src/components/AppShell/index.tsx`):
   - Entrada `reports-builder` → cambiar href a `/reports/designer`
   - Entrada `reports` → mantener `/reports`
   - NO eliminar las entradas

8. **Borrar modelos Prisma** en `apps/web/prisma/schema.prisma`:
   - `report_template`, `report_execution`, `report_definition`, `report_definition_h`, `report_subreport`
   - ⛔ NO tocar: `bug_report`
   
   ```bash
   pnpm --filter @ga10/web prisma migrate dev --name drop_legacy_reports_module
   ```

9. **Borrar claves i18n** en `messages/*.json`:
   - Claves `reports.*` y `reportDesigner.*` del módulo legacy
   - ⛔ NO tocar: `bugReport.*`

10. **Fix de imports colgantes**:
    ```bash
    pnpm typecheck
    ```
    Arreglar cualquier error que aparezca.

11. **Gate de salida**:
    ```bash
    pnpm typecheck && pnpm test
    git commit -m "feat(reports): remove legacy reports module (Phase 0)"
    ```

## Rules

- `prisma.md`, `server-layer.md`, `worker.md`

## Validation

- `pnpm typecheck` pasa sin errores
- `pnpm test` pasa sin errores  
- AppShell renderiza sin errores (entradas de nav actualizadas)
- Modelos `bug_report` y queue `bug-report-ai` intactos
