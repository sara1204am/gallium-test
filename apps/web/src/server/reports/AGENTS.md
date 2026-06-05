# AGENTS.md — apps/web/src/server/reports/

Server-side reports module. Handles PDF/DOCX generation, PKI signing, scheduled broadcasting, whitelisted Prisma queries for datasources, public report delivery, and **AI document-import-to-template recognition**.

## Subdirectories

| Dir | Phase | Purpose |
|-----|-------|---------|
| `engine/` | 2 | Render pipeline: frontend (@react-pdf) and backend (puppeteer HTML→PDF / docx) engines; `recognition-to-canvas` consumers share the `CanvasState` model |
| `pki/` | 2 | CA bootstrap, certificate issuance, OCSP-lite, CRL, digital signature via @signpdf |
| `formula/` | 2 | @formulajs/formulajs expression evaluator for dynamic field values |
| `queries/` | 4 | Whitelisted Prisma query definitions — never raw SQL, always model+relation select |
| `scheduler/` | 5 | Cron-based subscription runner, nextRunAt calculator |
| `delivery/` | 5 | Email/WhatsApp/Slack delivery adapters for broadcast jobs |
| `broadcasting/` | 5 | Bulk broadcast orchestration (recipient expansion, batching) |
| `import/` | 6 | Document import: rasterize (PDF first page via `pdfjs-dist` + `@napi-rs/canvas`); `recognition-to-canvas.ts` maps a `RecognizedSpec` → `CanvasState` (deterministic) |
| `ai/` | 6 | Vision recognizer + spec-refine prompts; recognition routed through the provider-policy `runVision` (§19), output coerced + Zod-validated |
| `layout/` | 6 | Auto-layout: semantic spec → deterministic placement engine (no overlaps) |
| `copilot/` | 6 | Natural-language canvas ops, applied as validated edit operations over the current `CanvasState` |
| `docuseal/` | — | External async signature via DocuSeal. `webhook-verify` (HMAC), `service` (`handleWebhook`/`getSignatureStatus`), `types` (zod). Submission CREATION lives in `apps/worker/src/jobs/docuseal/` (it owns the rendered PDF); the web side only handles the webhook + status query. |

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

## Document-import flow (AI → editable template)

```
POST /api/reports/ai/import-document   (magic-byte validated upload)
  ├─ image / PDF  → import/ rasterize → ai/ runVision (Claude→OpenAI chain, §19)
  │                 → RecognizedSpec (Zod, coerced) → returned to the review panel
  └─ DOCX         → S3 + reportDocxImportQueue → worker (LibreOffice → PDF)
                    → hub.emit('user:<id>','job:done') → POST .../recognize-converted
POST .../refine    → ai/ spec-refine (llm) → RecognizedSpec
POST .../generate  → import/ recognition-to-canvas (deterministic) → CanvasState
                     → REPLACE_CANVAS or create a new ReportTemplate
```

Vision/AI **always** runs in `apps/web` (logged to `ai_prompt_log`); the worker only converts/rasterizes. See `packages/shared/src/schemas/recognized-spec.ts` for the artifact.

### DocuSeal signature flow

```
worker report-generate.job → docuseal/submit (createSubmissionFromPdf) → ReportSignature(pending)
  → hub.emit user:<id> report:signature(pending)
DocuSeal → POST /api/reports/docuseal/webhook (HMAC) → docuseal/service.handleWebhook
  → download signed PDF + audit → MinIO reports/<id>.signed.pdf / .audit.pdf
  → ReportSignature(signed) → redis.publish report:signature:<id>
  → worker signature-broadcast → hub.emit user:<id> report:signature(signed)
```

**Dev:** the webhook needs a public URL. Expose the web app via ngrok/cloudflared and set that URL + `DOCUSEAL_WEBHOOK_SECRET` in the DocuSeal dashboard.

## Casbin resources

- `report:*` — CRUD on templates and generated reports
- `report:schedule` — subscription creation (editor+)
- `report:broadcast` — bulk broadcast (admin only)
- `report:publish` — publish template to marketplace (admin only)
- `report:public` — public report endpoint management (admin only)
- `report:pki` — PKI panel (admin only)
- `report:apikey` — API key management (admin only)
- `datasource:*` — whitelisted query admin (admin only)
