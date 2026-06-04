# Technical Domain

> The stack and the *why* behind it. Non-obvious decisions are spelled out so an agent does not have to reinfer them.

For the canonical stack list, see the root [`AGENTS.md`](../../AGENTS.md). This file focuses on **reasoning, not enumeration**.

## Process topology

```
┌──────────────────┐    HTTP / Server Actions    ┌──────────────────┐
│  Browser (PWA)   │ ─────────────────────────── │  apps/web        │
│  Next.js 15 +    │                             │  Next.js server  │
│  React 19 +      │ ─────── raw ws ────────────▶│  + Prisma 6      │
│  Dexie + OPFS    │                             └────────┬─────────┘
└────────┬─────────┘                                      │
         │                                                │
         │           ws (raw)                             │ Prisma
         ▼                                                ▼
┌──────────────────┐    BullMQ / pub-sub      ┌──────────────────┐
│  apps/worker     │ ◀──────── Redis 7 ──────▶│  Postgres 16     │
│  Node 22         │                          │  + pgvector      │
│  BullMQ workers  │                          └──────────────────┘
│  toad-scheduler  │
│  raw ws server   │           ┌──────────────────┐
└────────┬─────────┘           │  MinIO / S3      │
         └─────────────────────│  (object store)  │
                               └──────────────────┘
```

- **`apps/web`** owns HTTP, SSR, Route Handlers, Server Actions, Prisma migrations.
- **`apps/worker`** owns the raw `ws` server, the BullMQ consumers (OCR, Whisper, parse-document, anonymize), and `toad-scheduler` cron-like tasks (library orphan sweep, retention cleanup, nightly AI eval).
- **Redis** is the bus: BullMQ queues, rate limiting, Casbin policy reload (`acl:reload` channel), WebSocket fan-out.
- **Postgres 16** with **pgvector** for embedding search (`beneficiary`, `search_index`, `library_chunk`, `dms_chunk`, `address_book`).
- **MinIO / S3** for blob storage (DMS files, library documents, report exports).

## Non-obvious decisions

Each block follows the same shape: what was decided, the underlying reason, and where in the repo the constraint is enforced.

### Decision: Raw `ws` (not socket.io)
- **Why:** Minimalism + compatibility with a legacy `@fastify/websocket` wire format. The format `{ event: string, payload: unknown }` is shared via `packages/shared/src/types/ws-events.ts`.
- **Implication:** No rooms, no automatic reconnection logic. Reconnection is implemented in `src/hooks/useWebSocket*` and `src/context/WebSocketContext`. New events must be typed in `@ga10/shared`.
- **Source:** `.claude/rules/worker.md`, `apps/worker/AGENTS.md`.

### Decision: Dexie + OPFS for offline
- **Why:** PWA offline-first is a product pillar. Dexie (IndexedDB wrapper) holds structured records; OPFS (Origin Private File System, via a Web Worker) holds file blobs that are too large for IndexedDB. On reconnect, queued operations replay against the server.
- **Implication:** The `DataRepository` singleton dispatches online/offline internally. Components do not `fetch` directly — they call `dataRepository`.
- **Source:** `.claude/rules/data-layer.md`, `.claude/rules/storage.md` (§ Offline).

### Decision: Casbin for ACL
- **Why:** Granular, expressive, supports resource-pattern matching (`office:*`, `user:self`). Avoids hand-rolled permission code spread across handlers.
- **Implication:** Policies live in the `casbin_rule` table (managed by `casbin-prisma-adapter`), loaded into memory at server boot. A Redis pub/sub channel `acl:reload` triggers in-process reload after policy edits.
- **Source:** `.claude/rules/auth-acl.md`.

### Decision: Separate worker process
- **Why:** The web process should stay request/response. Long-running jobs (OCR can take minutes), the WebSocket server, and cron tasks must not compete with HTTP handlers for the event loop. Independent scaling.
- **Implication:** `apps/worker` is bootstrapped from `apps/worker/src/index.ts`. It connects to the same Postgres + Redis. Crashes do not take down HTTP.
- **Source:** Root `AGENTS.md`, `apps/worker/AGENTS.md`.

### Decision: Hard server / client boundary at `src/server/**`
- **Why:** Prevent accidental leakage of secrets, Prisma client, or server-only env vars into a `'use client'` bundle. The boundary is *physical*, not annotation-based.
- **Implication:** `src/server/**` may not be imported from `'use client'` files or from `src/lib/**` (client). Crossing the boundary requires a Route Handler or Server Action. Verified by import patterns in code review.
- **Source:** `.claude/rules/server-layer.md`, `apps/web/AGENTS.md` § Boundary rule.

### Decision: One repository file per Prisma model
- **Why:** Traceability. Anyone looking for "how do we read/write `beneficiary`" finds it at `src/server/repositories/beneficiary.ts`. No domain aggregates pretending to be services.
- **Implication:** Repository functions take a `PrismaClient` (or transaction client) as the first argument. ~32 repository files. Services compose repositories; they do not bypass them.
- **Source:** `.claude/rules/server-layer.md`.

### Decision: No DI framework, explicit context
- **Why:** Avoid "magic". The request context (`getRequestContext(req)` in `src/server/http/context.ts`) is passed explicitly to anything that needs auth, locale, or office scope. Dependers are visible.
- **Implication:** Function signatures grow. Adding a new piece of context means updating call sites. This is intentional friction.
- **Source:** `.claude/rules/server-layer.md`.

### Decision: `DataRepository` is the single client-side CRUD entry point
- **Why:** Centralizes online/offline dispatch, caching, retry, and conflict reporting. Components and hooks should be unaware of the transport.
- **Implication:** New entities register with the `DataRepository`. Components call `dataRepository.getMany(...)`, never `fetch('/api/...')`.
- **Source:** `.claude/rules/data-layer.md`.

### Decision: BullMQ for queues, toad-scheduler for cron
- **Why:** BullMQ provides durable retry and persistence on Redis — required for OCR / Whisper / scan jobs that can take minutes and must not be lost on restart. `toad-scheduler` is a small in-process scheduler for cron-like tasks, avoiding heavier dependencies.
- **Implication:** One BullMQ `Worker` per queue, defined in `apps/worker/src/jobs/*.job.ts`. Scheduled tasks in `apps/worker/src/scheduler/`.
- **Source:** `.claude/rules/worker.md`, `apps/worker/AGENTS.md`.

### Decision: `LocalSuggestionEngine` before LLM
- **Why:** AI suggestions should be near-instant and free when possible. Local Dexie-backed suggestions cover the most common cases (autocomplete from prior values, common patterns). The LLM is the fallback when local results are insufficient.
- **Implication:** AI hooks first call `LocalSuggestionEngine`. Only if local returns <3 results do they fall back to the LLM. This shapes both UX latency and cost.
- **Source:** `.claude/rules/ai-service.md`.

### Decision: Database-driven i18n
- **Why:** Translations evolve at runtime (admins edit, marketing tweaks copy). Shipping a JSON file for every change is unacceptable. Translations live in the `translation` table, served through next-intl's `getMessages` adapter.
- **Implication:** No hardcoded UI strings. Every visible string must be `useTranslations()`-resolved with a key. Adding a key uses `.claude/skills/add-translation-key/`.
- **Source:** `.claude/rules/i18n.md`.

### Decision: Modal Forms via Next.js intercepting + parallel routes
- **Why:** "Add new beneficiary" should open as a modal over the current list, but `/dashboard/beneficiaries/new` should also work as a deep link to a full page. Next.js intercepting routes give both for free.
- **Implication:** Add/edit forms live in two route trees: `(dashboard)/beneficiaries/new/page.tsx` (full page) and `@modal/(.)beneficiaries/new/page.tsx` (intercepted as modal). The pattern is automated by `.claude/skills/convert-form-to-modal/`.
- **Source:** `apps/web/src/components/modal/AGENTS.md`.

### Decision: Report Designer canvas + AI document-import to template
- **Why:** Reports outgrew "SQL template + params". The product needs a visual, JasperReports-like designer *and* a way to bootstrap a template from an existing document. The persisted model is a `CanvasState` (pages → positioned elements) stored as JSON in `report_template_v2.canvas_json`; a parallel "bands" model (`packages/shared/src/types/report-canvas.ts`) is **legacy/separate** — always confirm which a file uses.
- **Document import (brief §19):** an uploaded PDF/image/DOCX is **rasterized to an image and sent to vision** (never text-extracted), producing a unified `RecognizedSpec` (Zod, normalized 0..1 bboxes). A **deterministic mapper** (`recognition-to-canvas.ts`) turns the spec into the canvas — the LLM never emits canvas geometry. AI runs via the provider-policy (`runVision`), is logged to `ai_prompt_log`, and its JSON is coerced + Zod-validated before use. Recognized shapes carry kind + rotation.
- **Vision provider chain:** `VISION_POLICY` is ordered — Claude (anthropic) primary, OpenAI `gpt-4o` fallback — with a dedicated `AI_VISION_TIMEOUT_MS` (vision is far slower than text). Rasterization uses `pdfjs-dist` + `@napi-rs/canvas`; DOCX→PDF runs in the worker via headless LibreOffice. Vision **always** runs in `apps/web`; the worker only converts/rasterizes.
- **Source:** `apps/web/src/server/reports/` (`import/`, `ai/`, `engine/`), `apps/web/src/server/ai/providers/policy.ts`, `apps/web/src/components/reports/designer/`.

## Things the stack does NOT do

These are explicit non-choices, recorded to short-circuit "should we add X" conversations:

- **No GraphQL.** REST Route Handlers + Server Actions only. Cross-cutting reads happen via `DataRepository` and TanStack Query.
- **No ORM other than Prisma.** Repositories are thin Prisma wrappers, not query-builder abstractions.
- **No Redux.** State management is React Context (auth, WS, theme) + TanStack Query (server state) + Zustand (local feature state, e.g., form drafts).
- **No CSS-in-JS runtime.** Tailwind v4 + PrimeReact + global CSS in `src/styles/`. Component styles are utility classes.
- **No mocking the database in tests.** Tests hit a real Postgres (see `.claude/rules/testing.md`).
- **No `any` types.** Strict TypeScript. If `any` is truly unavoidable, an inline `// AI: any allowed because <reason>` comment is required.

## Where each decision lives in code

| Decision | Enforcement point |
|---|---|
| Server/client boundary | Directory structure + import lint patterns |
| Casbin policy reload | `src/server/auth/casbin/*` + Redis `acl:reload` subscriber |
| `DataRepository` singleton | `src/lib/data/` (client) + Route Handlers (server) |
| Repo-per-model | `src/server/repositories/*.ts` |
| Raw ws wire format | `packages/shared/src/types/ws-events.ts` |
| LocalSuggestionEngine first | `src/lib/ai/local-suggestion-engine.ts` |
| DB-driven i18n | `src/i18n/request.ts` + `translation` table |
| Modal Forms pattern | `@modal/(.)` parallel route segments |
| Report canvas + import | `report_template_v2.canvas_json` + `src/server/reports/import/` + `src/server/ai/providers/policy.ts` |

## Related documents

- Decision history with dates and consequences → [`decisions-log.md`](./decisions-log.md)
- ADR index (one-line table) → [`adr-index.md`](./adr-index.md)
- Where each piece of code lives → [`navigation.md`](./navigation.md)
