# AGENTS.md — apps/web/src/server/reports/

Server-side reports module. Handles PDF/DOCX generation, PKI signing, scheduled broadcasting, whitelisted Prisma queries for datasources, and public report delivery.

## Subdirectories

| Dir | Phase | Purpose |
|-----|-------|---------|
| `engine/` | 2 | Render pipeline: frontend (html2canvas→pdf-lib) and backend (puppeteer/docx) engines |
| `pki/` | 2 | CA bootstrap, certificate issuance, OCSP-lite, CRL, digital signature via @signpdf |
| `formula/` | 2 | @formulajs/formulajs expression evaluator for dynamic field values |
| `scheduler/` | 5 | Cron-based subscription runner, nextRunAt calculator |
| `delivery/` | 5 | Email/WhatsApp/Slack delivery adapters for broadcast jobs |
| `queries/` | 4 | Whitelisted Prisma query definitions — never raw SQL, always model+relation select |

## Import rules

- This directory is server-only. Never import from `src/lib/*` (client).
- Queue producers live in `src/server/queues/` — import the queue, not the job.
- All Prisma access via `import { prisma } from '@/server/prisma'`.
- PKI operations must read `PKI_PASSPHRASE` from env — never hardcode secrets.

## Orchestration tier

```yaml
orchestration:
  tier: opus
  reason: "High blast radius — report engine touches PKI, BullMQ, Prisma, and S3 in one flow"
```

## Key data flow

```
Route Handler
  → report.queue (BullMQ producer in src/server/queues/report.queue.ts)
    → apps/worker report-generate.job.ts (consumer)
      → engine/ render → pki/ sign → S3 upload
        → hub.emit('user:<id>', 'report:done', { jobId, filePath })
```

## Casbin resources

- `report:*` — CRUD on templates and generated reports
- `report:schedule` — subscription creation (editor+)
- `report:broadcast` — bulk broadcast (admin only)
- `report:publish` — publish template to marketplace (admin only)
- `report:public` — public report endpoint management (admin only)
- `report:pki` — PKI panel (admin only)
- `report:apikey` — API key management (admin only)
- `datasource:*` — whitelisted query admin (admin only)
