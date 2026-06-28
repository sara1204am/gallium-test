---
description: "[RPT-EPIC] Motor de generación PDF/DOCX (frontend @react-pdf + backend BullMQ+Puppeteer), sistema PKI y motor de fórmulas. Fase más compleja — usar Opus. Lee .claude/reports-epic/phase-2-engine.md."
epic: reports-module-rebuild
---

# [RPT-EPIC] rpt-2-engine — Motor de Generación + PKI + Fórmulas

> **BORRAR este archivo cuando termine la épica.**
> **Plan detallado:** `.claude/reports-epic/phase-2-engine.md`
> **Modelo recomendado:** Opus (múltiples sistemas críticos, errores sutiles en PKI y async)
> **Usar conversaciones separadas por sub-sistema** — ver §24.3 del brief.

## Inputs

- Fase 1 completada. Modelos Prisma migrados. Tipos en `packages/shared/src/types/reports.ts`.

## Sub-sistemas (ejecutar en conversaciones separadas)

### Sub-sistema A: Engine selector + DOCX engine
```
Prompt de inicio:
"Implementá engine-selector.ts en apps/web/src/server/reports/engine/engine-selector.ts
con la lógica del brief §5 (leer .claude/reports-epic/phase-2-engine.md §5).
Luego implementá docx-engine.ts usando la librería docx@^9.
El tipo CanvasState está en packages/shared/src/types/reports.ts."
```

### Sub-sistema B: Frontend engine (@react-pdf)
Usar skill `add-background-job` como referencia de patrón; adaptar para render en navegador.
```
Prompt de inicio:
"Implementá el frontend engine en apps/web/src/server/reports/engine/frontend-engine.ts.
Leer .claude/reports-epic/phase-2-engine.md §5.1 completo.
CRÍTICO: @react-pdf/renderer no renderiza HTML arbitrario.
Cada ElementType necesita su propio componente PDF."
```

### Sub-sistema C: Backend engine (BullMQ + Puppeteer)
Usar skill `add-background-job`.
```
Prompt de inicio:
"Implementá la queue report-generate en apps/web/src/server/queues/report-generate.queue.ts
y el worker job en apps/worker/src/jobs/report-generate.job.ts.
Leer .claude/reports-epic/phase-2-engine.md §5.2 completo.
Referencia de patrón de queue: apps/web/src/server/queues/ocr.queue.ts (bullmqConnection.connection).
Referencia de patrón de job: apps/worker/src/jobs/ocr.job.ts.
El archivo report-pdf.queue.ts fue eliminado en Phase 0, NO usarlo."
```

### Sub-sistema D: PKI (nueva conversación obligatoria)
```
Prompt de inicio:
"Implementá el sistema PKI completo en apps/web/src/server/reports/pki/.
Leer .claude/reports-epic/phase-2-engine.md §8 completo.
BUG CRÍTICO node-forge: NUNCA usar forge.pki.decryptRsaPrivateKey() — usar crypto.createPrivateKey() nativo."
```

### Sub-sistema E: Motor de fórmulas
```
Prompt de inicio:
"Implementá el wrapper de formula.js en apps/web/src/server/reports/formula/.
Leer .claude/reports-epic/phase-2-engine.md §7.3 completo.
NUNCA eval() — usar sandbox de formula.js. AI fields vía provider policy del repo."
```

## Steps (resumen ejecutivo)

1. **Engine selector** — `engine/engine-selector.ts` (lógica de decisión auto/frontend/backend)
2. **Frontend engine** — `engine/frontend-engine.ts` (@react-pdf, un renderer por ElementType)
3. **DOCX engine** — `engine/docx-engine.ts` (librería `docx`)
4. **Queue BullMQ** — `apps/web/src/server/queues/report-generate.queue.ts`
5. **Worker job** — `apps/worker/src/jobs/report-generate.job.ts` (Puppeteer + S3 + PKI)
6. **PKI completo** — `pki/{root-ca,intermediate-ca,certificate,signer,verifier,revocation}.ts`
7. **Script PKI init** — `scripts/pki-init.ts` (one-shot, genera Root CA)
8. **Motor fórmulas** — `formula/{engine,functions}.ts` (formula.js + AI fields)
9. **API routes** — `api/reports/{generate,status/[jobId],download/[jobId]}/route.ts`

## Rules

- `server-layer.md`: engines solo en `src/server/reports/`, NUNCA importar de `src/lib/` o `src/components/`
- `worker.md`: jobs SOLO en `apps/worker/src/jobs/`
- `security.md`: NUNCA `eval()` para fórmulas; PKI passphrase solo de env vars
- `ai-service.md`: AI fields vía `policy.ts` del repo, NO llamar anthropic directo

## Validation

```bash
# Tests unitarios
pnpm test -- apps/web/src/server/reports/engine/
pnpm test -- apps/web/src/server/reports/pki/
pnpm test -- apps/web/src/server/reports/formula/

# Typecheck
pnpm typecheck

# PKI dry-run
pnpm --filter @ga10/web tsx scripts/pki-init.ts --dry-run
```
