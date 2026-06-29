---
description: "[RPT-EPIC] Distribución: hook useReport, ReportButton/Viewer, suscripciones BullMQ cron, broadcasting masivo, email/webhook delivery. Lee .claude/reports-epic/phase-5-distribution.md."
epic: reports-module-rebuild
---

# [RPT-EPIC] rpt-5-distribution — Distribución: Hooks, Suscripciones, Broadcasting

> **BORRAR este archivo cuando termine la épica.**
> **Plan detallado:** `.claude/reports-epic/phase-5-distribution.md`

## Inputs

- Fases 2 y 4 completadas. Engines y datasources funcionando.

## Sub-agentes recomendados

### Sub-agente A: Hooks y componentes de invocación
```
Prompt:
"Implementá useReport en apps/web/src/hooks/use-report.ts (TanStack Query + polling).
Luego ReportButton.tsx (PrimeReact Button + ProgressSpinner) y ReportViewer.tsx
(modos modal y panel). Leer .claude/reports-epic/phase-5-distribution.md §9."
```

### Sub-agente B: Scheduler de suscripciones (BullMQ repeatable)
Usar skill `add-background-job` como referencia de patrón.
```
Prompt:
"Implementá cron.ts (BullMQ repeatable, NO node-cron) para suscripciones.
Registrar initScheduler en instrumentation.ts existente (SOLO agregar, no reemplazar).
date-fns-tz para params dinámicos de fecha. Leer .claude/reports-epic/phase-5-distribution.md §11."
```

### Sub-agente C: Broadcasting engine
```
Prompt:
"Implementá broadcaster.ts con reportBroadcastQueue (un job BullMQ por destinatario).
Progreso via WS hub existente en apps/worker. CSV import para destinatarios.
Leer .claude/reports-epic/phase-5-distribution.md §12."
```

## Steps (resumen)

1. **`use-report.ts`** — hook TanStack Query + polling a `/api/reports/status/[jobId]`
2. **`ReportButton.tsx`** — PrimeReact Button + ProgressSpinner + `useReport`
3. **`ReportViewer.tsx`** — modos modal (Dialog) y panel (Sidebar)
4. **Queue subscriptions** — `server/queues/report-subscription.queue.ts`
5. **Queue broadcast** — `server/queues/report-broadcast.queue.ts`
6. **`scheduler/cron.ts`** — BullMQ repeatable (scheduleSubscription, unschedule, initScheduler)
7. **`instrumentation.ts`** — agregar `initScheduler()` en el bloque nodejs existente
8. **`scheduler/date-params.ts`** — resolveDynamicParam con date-fns-tz
9. **`scheduler/broadcaster.ts`** — startBroadcast, jobs por destinatario
10. **Worker job subscriptions** — `apps/worker/src/jobs/report-subscription.job.ts`
11. **Worker job broadcast** — `apps/worker/src/jobs/report-broadcast.job.ts`
12. **`delivery/email.ts`** — nodemailer (patrón de `email.job.ts` del repo)
13. **`delivery/webhook.ts`** — fetch con anti-SSRF (mismos regex de Fase 4)
14. **API routes**: `/api/reports/broadcasting/`, `/api/reports/subscriptions/`
15. **UI**: `BroadcastingWizard.tsx`, `SubscriptionWizard.tsx` (skill `convert-form-to-modal`)

## Rules

- `worker.md`: jobs SOLO en `apps/worker/src/jobs/`
- `security.md`: anti-SSRF en webhook delivery
- BullMQ repeatable: usar `jobId=sub:[id]` para evitar duplicados
- `date-fns-tz` para TODOS los cálculos de fecha en executeSubscription
- `i18n.md`: textos de wizards via `useTranslations('reports.subscriptions')` / `reports.broadcasting`
- NO node-cron — solo BullMQ repeatable

## Validation

```bash
pnpm typecheck

# Manual:
# 1. <ReportButton> desde cualquier página → genera PDF
# 2. Crear suscripción → aparece en BullMQ repeatable (verificar en /admin/queues)
# 3. Pausar suscripción → repeatable job detenido
# 4. Broadcasting 3 destinatarios → start → BD actualiza sentCount a 3
```
