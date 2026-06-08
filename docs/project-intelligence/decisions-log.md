# Architecture Decision Log

> Chronological, newest first. Format described in [`../README_FOR_HUMANS.md`](../README_FOR_HUMANS.md) § Adding an ADR.

**Note on ADR-001 through ADR-010:** these entries are a **best-effort retroactive reconstruction** from `.claude/rules/`, `AGENTS.md` files, and existing code patterns at the time of writing (2026-05-21). Dates are approximate. Only ADRs added after this point are recorded in real time.

> **ADR-016+ live in [`decisions/`](./decisions/)** as standalone files, one per decision, with this file carrying a one-line pointer. The first such file is [`decisions/2026-06-05-unified-import-v2.md`](./decisions/2026-06-05-unified-import-v2.md) (Unified Import v2).

---

## ADR-015: Translation Manager rebuild

**Date:** 2026-05-28
**Status:** accepted (implemented)
**Context:** The legacy `/admin/i18n` module was a flat-table editor with no draft/publish workflow, no versioning, no history, no AI features, no design polish. Editing translations meant either modifying `apps/web/messages/*.json` by hand (slow, error-prone, no audit) or using the bare-bones existing UI (no diff, no validation, no rollback). It also blocked product features that depend on richer i18n semantics (per-key descriptions, glossary enforcement, tone consistency).
**Decision:** Replace the flat `translation` table + `/admin/i18n` UI with a normalized 9-table data model and a new `/admin/translations` module backed by a full draft → publish workflow, change history, BullMQ post-publish sync to `messages/*.json`, full Anthropic AI integration (generate, suggest, validate, detect-shared, smart merge, placeholder/length/glossary/tone checks), 6 prototype-anchored screens plus Glossary, AI Reports, Settings, and Flashcard, with onboarding/spotlight/tree-view enhancements. Design is faithful to the prototype at `tmp/translation_editor/`.
**Migration:** The legacy `translation` table is **renamed to `form_engine_translation`** (not dropped) because form-engine still uses it for runtime form chrome translations. The next-intl data is re-bootstrapped from `apps/web/messages/*.json` via the new idempotent bootstrap script. Old `/admin/i18n` files are deleted along with their API routes. The public `/api/i18n` GET route is adapted internally to read the latest PUBLISHED version snapshot, preserving its contract so the next-intl runtime fallback keeps working.
**Alternatives considered:**
- (Rejected) Extend the existing flat `translation` table with status + version columns — too much legacy baggage; the new domain needed proper normalization.
- (Rejected) Drop the legacy `translation` table outright — would break form-engine; renamed instead.
- (Rejected) Use the OpenAI-compatible client at `apps/web/src/server/ai/` — the design specified Anthropic SDK with `claude-sonnet-4-20250514` and per-response confidence scoring. A new singleton lives at `services/translations/ai/anthropic-client.ts`.
**Consequences:** Authors gain rollback, audit, AI assistance, and consistency enforcement (glossary, tone, placeholders, lengths). Sync surface area grows: a new BullMQ queue (`translation-ai`), a new scheduler job (snapshot pruning), and a new admin API surface (~43 endpoints). Operational cost: Anthropic spend per AI feature usage (rate-limited via the existing AI cost-tracking middleware).
**Implementation phases (single-pass subagent rebuild):**
- Phase 1 (commit 63afe6c): schema + bootstrap + module shell + UI primitives + Casbin.
- Phase 2 (commit ac86c72): editor core, 6 screens, 26 admin endpoints, post-publish-sync worker.
- Phase 3 (commit 5f31bf0): AI integration core, 17 AI endpoints, 6 worker handlers, bulk-review flow.
- Phase 4 (commit 9b278a1): Settings, Flashcard, Translate&Review, Glossary, AI Reports, Onboarding, Spotlight, Tree view, Tone, Preview iframe.
- Phase 5 (commit b587cc5): i18n migration (370+ keys, ES/FR fully translated), a11y, responsive, 66 tests, perf.
- Phase 6 (commit e62fe20): MDX docs sidebar, AGENTS.md, decisions log, env vars, residual i18n cleanup, Playwright fixture.
**References:** `apps/web/src/app/(dashboard)/admin/translations/AGENTS.md`; `apps/web/prisma/migrations/20260527183757_translation_manager_rebuild`; `tmp/translation_editor/ORCHESTRATION.md`; commits `63afe6c`, `ac86c72`, `5f31bf0`, `9b278a1`, `b587cc5`, `e62fe20`.

---

## ADR-014: Zinc-pattern CI/CD pipeline with GitHub Actions

**Date:** 2026-05-28
**Status:** accepted
**Context:** Gallium needed a repeatable, zero-touch deploy pipeline for `ga10.tutator.dev`. The server runs a generic "zinc" runtime container (`gallium-runtime`) shared across all clients — code is injected at deploy time, not baked into the image. Several non-obvious constraints shaped the design: `NEXT_PUBLIC_*` env vars must be baked at build time (not injected at runtime), pnpm bind-mounts a host `.env` file whose inode must not change (otherwise the container loses the mount), and the worker requires a tsx ESM loader flag because tsx ships as a shell script.
**Decision:** GitHub Actions pushes to `master` trigger a pipeline that (1) builds Next.js in the CI runner with `NEXT_PUBLIC_*` values from GitHub secrets, (2) packages a tarball of source + build output (no `node_modules`), (3) SCPs to the host, (4) `docker cp`s into `ga10-runtime-1`, and (5) runs `pnpm install → prisma migrate → pm2 startOrRestart` inside the container via `docker exec`. nginx-proxy-manager (NPM) routes port 80/443; a persistent custom location block at `/data/nginx/custom/server_proxy.conf` routes WebSocket traffic to the worker on `:4400`.
**Consequences:** `NEXT_PUBLIC_*` changes require a full rebuild (push to `master`). Host `.env` edits must use Python in-place writes (not `sed -i`) to preserve the inode. Adding a new secret requires `gh secret set` + a `master` push. No automated rollback — revert via `git revert HEAD && git push origin master`.
**References:** `.github/workflows/deploy.yml`, `ecosystem.config.js`, `docker-compose.portainer.yml`, `docs/project-intelligence/ci-cd.md`.

---

## ADR-016: Vision provider chain — Claude primary, OpenAI fallback

**Date:** 2026-06-03
**Status:** accepted
**Context:** Document recognition needs a multimodal model. OpenAI-only vision was a single point of failure (the configured key was invalid), while a working Anthropic key was already present. Vision calls also routinely take 18-40s — far longer than text — and were tripping the 20s text timeout.
**Decision:** `VISION_POLICY` (in `src/server/ai/providers/policy.ts`) is an ordered chain: anthropic (`claude-sonnet-4-6`) primary, openai (`gpt-4o`) fallback. `runVision` skips a provider with no key, falls back on error, and throws an aggregate only if every provider fails. Vision uses a dedicated `AI_VISION_TIMEOUT_MS` (default 60s), separate from `AI_TIMEOUT_MS`.
**Consequences:** Recognition survives a dead/missing provider key and slow pages. Callers still never hardcode a model (the policy owns provider+model); adding a third vision adapter is a one-line policy change.
**References:** `src/server/ai/providers/policy.ts`, `src/server/ai/env.ts`; `.claude/rules/ai-service.md` (§19).

---

## ADR-015: Document import → editable template via rasterize-then-vision

**Date:** 2026-06-03
**Status:** accepted
**Context:** Users want to upload a PDF/image/Word file and get an editable report template. Brief §19.1 mandates AI **vision** (not text extraction) for fidelity to the original layout.
**Decision:** Every upload is rasterized to a PNG (image as-is; PDF first page via `pdfjs-dist` + `@napi-rs/canvas`; DOCX→PDF via headless LibreOffice in the worker) and sent to `runVision`. The model returns a unified **`RecognizedSpec`** (Zod schema, normalized 0..1 bboxes), which is coerced + Zod-validated; then a **deterministic mapper** (`recognition-to-canvas.ts`) builds the `CanvasState`. The LLM never emits canvas geometry directly. Async DOCX jobs are tracked in `report_document_import`; AI always runs in `apps/web` (the worker only converts/rasterizes).
**Consequences:** Layout fidelity plus one testable mapping seam. LLM style drift (numeric font weights, extra keys, out-of-range bbox) is absorbed by a coercion pass before validation. Recognized shapes carry kind + rotation.
**References:** `src/server/reports/import/`, `src/server/reports/ai/`, `packages/shared/src/schemas/recognized-spec.ts`.

---

## ADR-014: Report Designer canvas as the report-template model

**Date:** 2026-06-03
**Status:** accepted
**Context:** The original report model (`report_template` + hardcoded SQL + Handlebars) could not express a visual, drag-and-drop studio with shapes, charts, KPIs, and shared header/footer zones.
**Decision:** A template is a **`CanvasState`** (pages → positioned elements) persisted as JSON in `report_template_v2.canvas_json`, versioned in `report_template_version`. The canonical model is the pages-based `CanvasState` in `packages/shared/src/types/reports.ts`; the bands-based `ReportCanvas` in `report-canvas.ts` is **legacy/separate**. Rendering reuses the same `CanvasState` in both the @react-pdf frontend engine and the shared HTML backend renderer (Puppeteer, worker).
**Consequences:** One model drives editing, preview, and export. A new element kind (e.g. shapes) is added in one schema + renderer + mapper. Two canvas types coexist in the codebase — always confirm which one a file uses.
**References:** `packages/shared/src/types/reports.ts`, `src/components/reports/designer/`, `src/server/reports/engine/`.

---

## ADR-013: `unified_application_log` for centralized monitoring

**Date:** 2026-05-20
**Status:** accepted
**Context:** The `system_log` table captured only HTTP-level events (middleware). Domain-level events (a user submitted a form, an admin changed a casbin rule, a beneficiary was anonymized) were scattered across feature-specific logs or were not logged at all. An admin dashboard with AI-generated nightly insights was needed for operational visibility.
**Decision:** Introduce `unified_application_log` (module, action_type, metadata JSON, user, office) as a single sink for domain events. Frontend user actions are also routed here. A nightly scheduler task summarizes recent activity via the AI capability layer and surfaces insights in `/admin/logs`.
**Consequences:** Centralized observability without external tooling. Slight write overhead on hot paths — must be selective about what to log. Future work: structured query builder over this table.
**References:** commits `c296227`, `a631cf9`; `src/app/(dashboard)/admin/logs/`, `apps/worker/src/scheduler/`.

---

## ADR-012: Form Engine supersedes Form Builder v3

**Date:** 2026-05 (active migration)
**Status:** accepted
**Context:** The legacy Form Builder (`form_definition` + `form_field_config` + `form_field_override`) became hard to extend: schema versioning, reusable components, services, and visual authoring required architectural changes that did not fit the existing tables.
**Decision:** Introduce the **Form Engine** as a parallel system: `form_engine_project` (workspace), `form_engine_component` (reusable building block), `form_engine_service` (declarative behavior), `form_engine_workbench_form`, `form_engine_form_version`, `form_engine_catalog`. Both systems coexist. New forms go through Form Engine; legacy forms continue to work.
**Consequences:** Two coexisting form systems for the foreseeable future. Documentation and skills explicitly distinguish (`forms/AGENTS.md` vs `form-engine/AGENTS.md`). Migration of legacy forms is opt-in, not forced.
**References:** `apps/web/src/components/form-engine/AGENTS.md`, `apps/web/src/server/services/form-engine/AGENTS.md`, recent commits `56df19e`, `ba1bebc`, `bbc4c1f`, `e44d8f1`.

---

## ADR-011: Dynamic Report Query Builder

**Date:** 2026-05
**Status:** accepted
**Context:** The original reporting system (`report_template` with hardcoded SQL + Zod params) was safe but rigid. Non-SQL users could not compose their own queries; new reports required a developer change.
**Decision:** Add a **Dynamic Query Composition Engine** and a **Visual Query Builder UI** in the Report Designer. Stored in `custom_query_definition`. The engine composes safe SQL fragments from user input; the UI lets non-developers assemble queries against a whitelist of joinable entities.
**Consequences:** Faster turnaround on ad-hoc questions. Surface area for query injection grew — composition logic is the security-critical boundary; reviewed in `src/server/reports/`.
**References:** commits `f202076`, `7c6f367`, `20260519211736_add_custom_query_builder` migration.

---

## ADR-010: Database-driven i18n (retroactive)

**Date:** preexisting (~Phase 0)
**Status:** accepted
**Context:** UI copy changes frequently (admin tweaks, marketing). Shipping a new JSON bundle for each change is unacceptable. Translations also need to be office-overridable in some cases.
**Decision:** Translations live in the `translation` table (module + key + locale). next-intl's `getMessages` is adapted to read from the DB. No hardcoded UI strings — every visible string goes through `useTranslations()`.
**Consequences:** Runtime flexibility, admin-editable copy, but every new key requires a DB row (skill `add-translation-key/` automates this). next-intl's static-JSON convenience is lost.
**References:** `.claude/rules/i18n.md`, `src/i18n/`.

---

## ADR-009: Modal Forms via intercepting + parallel routes (retroactive)

**Date:** preexisting (~Phase 0)
**Status:** accepted
**Context:** Add/edit forms should open as a modal over the current list view (preserving context), but also be deep-linkable as full pages (shareable URLs, refresh-safe).
**Decision:** Use Next.js **intercepting routes** + the `@modal` parallel route slot. Each add/edit form lives twice: `(dashboard)/<entity>/new/page.tsx` (full page) and `@modal/(.)<entity>/new/page.tsx` (modal). The pattern is automated by the `convert-form-to-modal` skill.
**Consequences:** Two route definitions per form. Worth it for the dual-mode UX. The intercepting-route mental model is unusual — `apps/web/src/components/modal/AGENTS.md` documents it.
**References:** `apps/web/src/components/modal/AGENTS.md`, `.claude/skills/convert-form-to-modal/`.

---

## ADR-008: `LocalSuggestionEngine` before LLM (retroactive)

**Date:** preexisting
**Status:** accepted
**Context:** AI suggestions must feel instant and avoid LLM cost on every keystroke. Many suggestions can be served from local history (autocomplete-style) without any model call.
**Decision:** All AI hooks first query a Dexie-backed `LocalSuggestionEngine`. The LLM is invoked only if local returns fewer than 3 results.
**Consequences:** Sub-100ms suggestion latency for common cases, zero token cost for repeat patterns. Cold-start UX (no local history yet) falls back to LLM.
**References:** `.claude/rules/ai-service.md`, `src/lib/ai/local-suggestion-engine.ts`.

---

## ADR-007: `DataRepository` as single client-side CRUD entry point (retroactive)

**Date:** preexisting
**Status:** accepted
**Context:** Components were calling `fetch('/api/...')` directly. This made offline support, retry, caching, and conflict reporting impossible to centralize.
**Decision:** Introduce a `DataRepository` singleton that owns all entity CRUD on the client. It dispatches online/offline internally. Components and hooks call `dataRepository.getMany('beneficiary', filter)`; they never `fetch`.
**Consequences:** Uniform offline behavior. A single place to add cross-cutting concerns (rate limiting, telemetry). New entities must register with the repository.
**References:** `.claude/rules/data-layer.md`, `src/lib/data/`.

---

## ADR-006: No DI framework — explicit context (retroactive)

**Date:** preexisting
**Status:** accepted
**Context:** "Magic" containers (NestJS-style) hide dependencies and make refactors painful. Plain Next.js functions are easier to reason about.
**Decision:** No DI framework. The request context is built once by `getRequestContext(req)` in `src/server/http/context.ts` and passed explicitly to anything that needs auth, locale, or office scope.
**Consequences:** Function signatures grow with each cross-cutting concern. New context fields require updating call sites. This friction is intentional — it keeps dependencies visible.
**References:** `.claude/rules/server-layer.md`.

---

## ADR-005: One repository file per Prisma model (retroactive)

**Date:** preexisting
**Status:** accepted
**Context:** Domain-driven aggregates (a "BeneficiaryService" that hides its tables) made it hard to find where data was being read or written. Code review and refactors suffered.
**Decision:** One file per Prisma model in `src/server/repositories/`. Functions take a `PrismaClient` as first argument. Services *compose* repositories; they do not bypass them.
**Consequences:** ~32 repository files. Easy to find. Slight duplication in cross-entity queries (mitigated by service layer).
**References:** `.claude/rules/server-layer.md`.

---

## ADR-004: Hard server / client boundary at `src/server/**` (retroactive)

**Date:** preexisting
**Status:** accepted
**Context:** Accidental imports from server code into client bundles can leak secrets, the Prisma client, or server-only env vars. Annotation-based marking ("use server" / "use client") is too easy to violate.
**Decision:** Make the boundary *physical*. `src/server/**` must never be imported by a `'use client'` file or by `src/lib/**` (client). The boundary is crossed only via Route Handlers or Server Actions.
**Consequences:** Clear blame line for security review. Refactors that move code across the boundary are forced to be explicit.
**References:** `.claude/rules/server-layer.md`, `apps/web/AGENTS.md` § Boundary rule.

---

## ADR-003: Separate worker process (retroactive)

**Date:** preexisting
**Status:** accepted
**Context:** OCR, Whisper, document parsing, and AI tasks can run for minutes. The WebSocket server holds long-lived connections. Both compete with HTTP request handlers for the event loop. Restart semantics differ.
**Decision:** Run a separate Node 22 process at `apps/worker/`. It owns the BullMQ consumers, the raw `ws` server, and the `toad-scheduler` cron-like tasks. It connects to the same Postgres + Redis as `apps/web`.
**Consequences:** Independent scaling and restart. Crashes do not affect HTTP. Two processes to deploy and observe.
**References:** Root `AGENTS.md`, `apps/worker/AGENTS.md`.

---

## ADR-002: Casbin for access control (retroactive)

**Date:** preexisting
**Status:** accepted
**Context:** Hand-rolled permission checks scattered across handlers are unmaintainable. Multi-tenant + role + resource-pattern access (e.g., `office:*`, `user:self`) needs an expressive policy language.
**Decision:** Use Casbin with the Prisma adapter. Policies stored in `casbin_rule`. Loaded into memory at server boot. A Redis pub/sub channel `acl:reload` triggers in-process reload after edits.
**Consequences:** Powerful and centralized. Adds a learning curve for the policy syntax. In-memory load is fast but requires the reload mechanism for edits.
**References:** `.claude/rules/auth-acl.md`, `src/server/auth/casbin/`.

---

## ADR-001: Raw `ws` (not socket.io) — retroactive

**Date:** preexisting
**Status:** accepted
**Context:** The transport layer needed to be compatible with a prior `@fastify/websocket` wire format used by a precursor system. Minimum dependencies preferred.
**Decision:** Use raw `ws` on both server (in `apps/worker`) and client. Wire format is `{ event: string, payload: unknown }` JSON, defined in `packages/shared/src/types/ws-events.ts`.
**Consequences:** No socket.io rooms, no built-in reconnection, no fallback transports. Reconnection logic is hand-rolled in `src/hooks/useWebSocket*`. Event types must be added to shared.
**References:** `.claude/rules/worker.md`, `apps/worker/src/ws/`.
