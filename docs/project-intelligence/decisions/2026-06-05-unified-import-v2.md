# ADR-016: Unified Import v2

**Date:** 2026-06-05
**Status:** accepted (implemented)
**Context:** Three separate bulk-import flows had drifted apart and were each carrying their own weight:
1. `/admin/import` — generic admin ingest (CSV/XLSX, manual mapping, single-entity).
2. `/address-book/import` — address-book-specific wizard, duplicated mapping/validation/confirm code.
3. `/catalog/import` — left alone in v2; the unified engine now also backs it (deferred to a follow-up, intentionally *not* removed from the registry).

The two copies diverged on:
- **State shape** — different `data_import_batch` payloads, no shared `level` / `parentRowId` / `fieldErrors` / `diffJson` semantics.
- **Undo** — address-book had no undo; admin had ad-hoc `entity_audit_log` rows. No reliable replay-from-snapshot.
- **AI features** — neither flow exposed header normalization, quality report, or error explanation. A duplicated fork was being proposed.
- **Multi-level** — neither flow supported parent+child (e.g. beneficiary + portal account) in a single CSV.
- **Dead code** — `contact-import-bulk` queue and job had outlived their flow.

**Decision:** Replace both flows with a single unified import system mounted at `/admin/import`. The wizard is the same component for every entity type, driven by a per-entity registry and a multi-level registry. New Prisma columns on `data_import_batch` (`level`, `file_key_parent`, `file_key_child`, `parent_entity_type`, `child_entity_type`, `parent_key_column`, `child_fk_column`, `child_fk_lookup`, `validation_status`, `validation_errors`, `duplicate_strategy`, `file_encoding`, `upsert_key`) and on `data_import_row` (`level`, `parent_row_id`, `diff_json`, `field_errors`) back the richer state. A new `data_import_template` table stores saved mappings (per-user, optionally shared with office). The `_upsertKey` magic string is promoted from inside the `mapping` JSON to its own `upsert_key` column, with a one-shot backfill that migrates in-flight and terminal batches and strips the key from the JSON.

**Why a single flow (not three wizards):**
- One wizard, one set of UX tests, one undo story, one Casbin surface (`data_import:<entityType>`).
- New entity types register in `packages/shared/src/schemas/import-registry.ts` and immediately inherit the wizard, the AI features, and the undo path.

**Why two BullMQ queues (`data-import-validate` + `data-import-execute`):**
- **Validate is dry-run, concurrency 1.** Validation can be triggered repeatedly as the user re-maps columns; running it serial keeps row-level error attribution deterministic for the UI and avoids stampeding MinIO.
- **Execute is real, concurrency 2.** Execution is rate-limited by the database (unique-key conflicts, version-log writes) more than by compute, so a small concurrency cap is sufficient and lets the worker host the long-running stream-from-MinIO path without piling up.
- Splitting them also lets `data-import-validate` emit a `PENDING → VALIDATED|FAILED` status without ever touching entity tables — a clean dry-run contract.

**Why two levels (parent + 1 child), not N:**
- The product needs were exactly three concrete pairs (see `IMPORT_PARENT_CHILD_PAIRS` in `packages/shared/src/schemas/import-registry.ts`): beneficiary + portal account, beneficiary + form assignment, office + staff assignment. All three are 1:1 or 1:N with the parent keyed by an existing unique field.
- A two-level engine is the smallest design that covers those pairs; a recursive / N-level engine would be a research project. The schema and registry are written to leave room to add a third level later, but the worker is intentionally limited to 2.

**Why snapshot-based undo (`entity_version_log`):**
- The sync engine already writes `entity_version_log` rows for every entity mutation. Reusing the same store means a rollback is "delete rows whose `import_batch_id` matches, then replay in reverse from the version log" — no new audit store, no diff table to maintain.
- The new `entity_version_log.import_batch_id` (and a matching `entity_audit_log.import_batch_id`) column makes the rollback query a single indexed lookup. The rollback route is the only place that knows how to read the version log; the writer path is unchanged.

**Why AI scope = normalization + analysis (not auto-fix):**
- **Header normalization (Feature A):** maps `LAST NAME` / `apellido` / `lastname` to a canonical field name. Low-risk, deterministic, high-UX value.
- **Quality report (Feature B):** per-field completeness, anomaly counts, type-coercion suggestions, natural-language summary. Read-only.
- **Error explanation (Feature C):** clusters failed rows, suggests a one-line fix, optionally marks patterns as `fixableAutomatically`. Read-only — the user is the actor.
- **Explicitly excluded:** AI auto-fix that mutates row data, AI auto-mapping of FKs across files, AI schema discovery. These would be Tier 2 (mutating) and are deferred.
- All three features are gated by `DataImportAiSettings` (`headerNormalization`, `qualityReport`, `errorExplanation`, `optOutPii`) which lives on the import-batch payload. Per-office toggle is on the roadmap; v2 ships per-batch.

**Why DeepSeek V4 Flash is a note (not implemented):**
- Engineering evaluation: the unified import AI surface uses the same client as the rest of the app (`apps/web/src/server/ai/`). Swapping providers is a configuration change, not a code change.
- Cost reason: DeepSeek V4 Flash is ~10× cheaper than the current default per token, and import workloads are bursty (100s of rows at a time, then idle for hours). The estimated saving is ~$0.05 per 1 000 imported rows on the current default provider.
- Privacy reason: PII flows to the LLM during normalization and error explanation. Some offices cannot route data to DeepSeek's hosted API; the per-batch `optOutPii` toggle is the existing escape hatch.
- Action item for infra: expose `DEEPSEEK_API_KEY` and a `LLM_PROVIDER=deepseek` env switch in a follow-up. **Out of scope for v2.**

**Migration:**
- `20260605233804_unified_import_v2` adds the new columns, the `data_import_template` table, the `import_batch_id` columns, and the supporting indexes. It also runs the `_upsertKey` backfill in a single statement.
- The legacy `contact-import-bulk` queue and job are **deleted**, not renamed.
- Address-book import endpoints (`/api/address-book/import/*`) are kept as thin shims that delegate to the unified service. The page is removed in a follow-up.
- Catalog import stays on its own path for v2; the unified registry is prepared to absorb it later (the model list already includes `catalog_item`).

**Alternatives considered:**
- (Rejected) Keep three wizards, share a service layer — the divergence had already happened at the state-shape level, and Casbin would still need three resource keys. Sharing services without sharing state would be cosmetic.
- (Rejected) One queue with two job types — would force the UI to wait synchronously for the dry-run, breaking the "validate, re-map, validate again" loop.
- (Rejected) N-level recursive engine — none of the three product pairs need it. YAGNI.
- (Rejected) Diff-table-based undo (separate `import_undo_log`) — duplicates `entity_version_log` and creates a second source of truth for "what did the row look like before?".
- (Rejected) AI auto-fix (Tier 2) — irreversible mutations from an LLM. Would require per-cell diff + per-cell confirm; defer to a later ADR.
- (Rejected) Implement DeepSeek provider in v2 — provider abstraction is already in place; configuration-only switch is the right surface. PII routing is the open question.

**Consequences:**
- One wizard, one undo story, one AI surface, one Casbin namespace.
- New Casbin resource keys: `data_import:<entityType>` (e.g. `data_import:beneficiary`, `data_import:address_book`). Enforced at the entry point of every unified endpoint.
- **PII risk:** headers, sample rows, and error rows are sent to the LLM for normalization / quality / explanation. The per-batch `optOutPii` flag must be respected at the prompt-construction layer; never include actual row data when the flag is true (headers and field names are OK).
- Operator cost: ~$0.05 per import when all three AI features are enabled. Negligible vs. the manual hours saved.
- New services in `apps/web/src/server/services/`: `data-import-{parser,validator,mapper,executor,template,history,diff,ai-quality,ai-error-explainer,ai-helper}.service.ts` + `data-import-registry.service.ts` + `data-import-autodiscovery.service.ts` + `data-import-shared.ts`.
- New queues: `data-import-validate` (concurrency 1) and `data-import-execute` (concurrency 2). The old `data-import` queue is left in place for the address-book shim during the deprecation window.
- Worker streams from MinIO via `getObjectStream` — no buffering of large files in memory. (See `apps/worker/src/jobs/data-import-{validate,execute}.job.ts`.)

**References:**
- Migration: `apps/web/prisma/migrations/20260605233804_unified_import_v2/`.
- Registry: `packages/shared/src/schemas/import-registry.ts` (`IMPORT_PARENT_CHILD_PAIRS`, `DataImportAiSettings`, `DEFAULT_AI_SETTINGS`).
- Wizard: `apps/web/src/app/(dashboard)/admin/import/import-client.tsx`.
- Worker: `apps/worker/src/jobs/data-import-validate.job.ts`, `apps/worker/src/jobs/data-import-execute.job.ts`.
- Removed: `apps/web/src/server/queues/contact-import-bulk.queue.ts`, `apps/worker/src/jobs/contact-import-bulk.job.ts`.
