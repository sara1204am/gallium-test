# Anonymizer module — full refactor design & plan (2026-06-02)

Driven by `tmp/anonymizer/anonymizer/` (prototype = UI/visual + functional source of truth: `Anonymizer-Spec.md`, `uploads/anonymizer-ui-spec.md`, `*.jsx`, `data.js`, screenshots). Same hybrid-spec, multi-phase, in-place pattern as the offices refactor. The module **already exists** in a basic form; this enriches it to match the prototype with a real backend.

## Locked decisions (confirmed by Abel)

- Scope: **full real refactor**, multi-phase, in-place at `/admin/anonymizer` + `/api/admin/anonymizer`.
- Multi-entity **real redaction**: beneficiary + user + office.
- Bulk on its **own dedicated page** `/admin/anonymizer/bulk` (do NOT modify `/beneficiaries`).
- Accent = **global theme primary** (not forced indigo).
- Progress: **persist DETECTING/REDACTING** as real statuses + WS `job:progress`.
- Grace 5s = **client-side hold** (no POST until countdown ends; pause on tab hidden).
- AI detection step = **real LLM endpoint** (field names only) + `ai_prompt_log`.
- Prisma migrations **authorized**, confirming each `migrate`.
- Variant defaults: stats=`strip`, wizard=`stepper`, irreversible banner=`danger`, grace=`inline`.

## Real-vs-prototype reconciliation

The prototype mock fields don't all exist on the real models. The shared field registry uses **real Prisma fields**:

- `beneficiary`: firstName, lastName, email, username, password, birthDate, photo (PII); genderCt, gradeLevel, cityCt, teacherCt (non-PII). No phone/nationalId/address columns.
- `user`: firstName, lastName, email, username, password, phone, address, birthDate, profileImage.
- `office`: address, addressStreet, addressPostalCode, addressCity, phone, gpsCoordinates, notes.

Redaction strategy per field: string columns → `[REDACTED]`; date/catalog columns → `null` (Prisma type-safe). Non-existent template fields are intersected away silently (spec §6.2).

`ai_prompt_log` real columns: `feature, model, inputTokens, outputTokens, durationMs, status` (NOT the prototype's surface/prompt/cost). `withAuth` auto-verifies CSRF on mutations (zn45_csrf double-submit) — POST already protected; we still consolidate `readCsrf()` client-side per spec §2.5.

## Architecture (Controller → Service → Repository)

```
packages/shared/src/types/anonymizer.ts   # SHARED registry: entity types, field map (+pii+redact), templates, statuses
apps/web/src/lib/csrf.ts                   # shared readCsrf() (anonymizer/retention/import)
apps/web/src/app/(dashboard)/admin/anonymizer/
  page.tsx loading.tsx error.tsx anonymizer-client.tsx
  bulk/{page.tsx,bulk-client.tsx}
  components/* hooks/* anonymizer.css AGENTS.md
apps/web/src/app/api/admin/anonymizer/
  route.ts (GET logs + POST job; multi-entity; fields[]; dup-check 409)
  stats/route.ts  fields/route.ts  detect/route.ts  search/route.ts  bulk/route.ts
apps/web/src/server/http/schemas/anonymizer.ts
apps/web/src/server/services/anonymizer.service.ts
apps/web/src/server/repositories/anonymizer.repository.ts
apps/worker/src/jobs/anonymizer.job.ts     # multi-entity + persist stages + emit job:progress
packages/shared/src/types/ws-events.ts     # job:progress already typed (reuse)
```

## Phased plan (gate each phase: `pnpm --filter @ga10/web typecheck` zero NEW errors vs 17-error baseline; worker typecheck)

- **Phase 0 — Foundations (no migration):** shared `anonymizer.ts` registry; shared `src/lib/csrf.ts` + refactor retention/import/anonymizer clients to use it.
- **Phase 1 — Data:** `anonymizer_log.status` → enum incl. DETECTING/REDACTING/QUEUED; confirm before `migrate`.
- **Phase 2 — Backend:** Zod schemas + service + repository + endpoints (stats, fields, detect, search, jobs multi-entity, bulk) + Vitest.
- **Phase 3 — Worker + WS:** multi-entity redaction (string/null strategy), persist stages, emit `job:progress`.
- **Phase 4 — UI individual:** primitives/CSS, stats (strip), wizard (stepper), audit log, grace, progress, page states, i18n.
- **Phase 5 — Bulk:** dedicated page + flow (toolbar, field dialog, confirm, grace, bulk progress via WS).
- **Phase 6 — Close:** Playwright e2e (CF/CE/UA), Vitest, `pnpm i18n:sync` 7 locales, AGENTS.md, knip, holistic review.

Branch: `anonymizer-refactor` (off `offices-refactor` HEAD). e2e: admin@ga10.local / Admin123!Admin; dev port 3650 → `E2E_BASE_URL`.
