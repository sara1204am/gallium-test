# Offices Refactor — Phase 4 (Form, Detail, Trash, Map, AI/Stats) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:subagent-driven-development. Steps use `- [ ]`.

**Goal:** Complete the offices feature surface: real backend endpoints (trash, restore, stats, AI GPS, AI standardize-address) + the UI that uses them — the 3-tab OfficeForm (IconPicker, HoursEditor, AI buttons), the rich Detail page (type badge, parent link, real Statistics, hours, sub-offices, restore), the Trash page, and the Leaflet Map view with a Tree/Map toggle.

**Architecture:** Backend first (each endpoint is `withAuth`+Zod+service+repo, reuses existing infra: `llm()`, `geocode()`, `checkAiBudget`/`checkAiUserRate`, `ai_prompt_log`, `ai_spend_monthly`, `beneficiary`/`dms` counts). Then UI wired via the client API (`@/lib/api/office`) + TanStack Query. Visual fidelity follows the prototype + offices-spec.md §9 (form), §10 (detail), §11 (trash), §8 (map), §12 (shared). Strings via `useTranslations('dashboardPages.offices')`.

**Tech Stack:** Next.js 15 / React 19, PrimeReact, RHF + Zod + @hookform/resolvers v5, TanStack Query, Leaflet (NEW dep), next-intl, Vitest.

**References:** spec `tmp/offices/office/offices-spec.md` §8–§12, prototype `tmp/offices/office/offices-form.jsx`, `offices-detail.jsx`, `offices-map.jsx`, `offices-components.jsx`. Decisions: `/admin/offices` routes + `/api/admin/offices` API; `/api/ai/office-*` for AI. **Gate = web typecheck stays 0; worker typecheck passes; office tests green.**

Branch `offices-refactor` (continues from Phase 3 HEAD `da90d29`).

Server infra (verified, reuse): `withAuth` (`@/server/http/with-auth`), `json`/`error` (`@/server/http/response`), `ValidationError`/`NotFoundError`/etc (`@/server/http/errors`), `requireOfficeWrite`/`enforce` (office.service / acl), `llm()` (`@/server/ai/client`, `.complete({system,user,json:true})`), `geocode()` (`@/server/services/geocoding.service`), `checkAiBudget` (`@/server/services/ai-budget.service`), `checkAiUserRate` (`@/server/auth/rate-limit`), `ai_prompt_log` table + `ai_spend_monthly` MV, `prisma.beneficiary.count`, `prisma.dms.count`. AI route skeleton pattern: `apps/web/src/app/api/ai/suggest/route.ts`. AI prompt/service pattern: `apps/web/src/server/ai/prompts/auto-suggest.ts` + `services/ai.service.ts`.

---

## PART A — BACKEND

## Task 1: Trash + Restore (repo + service + routes + client)

**Files:** modify `office.repository.ts`, `office.service.ts`, `lib/api/office.ts`; create `app/api/admin/offices/trash/route.ts`, `app/api/admin/offices/[id]/restore/route.ts`; add service tests.

- [ ] **Step 1 (repo):** add `findTrashedOffices(prisma, opts?: {officeIds?: string[]}): Promise<OfficeRow[]>` (same select, `where: { softDelete: true }`, optional scope) and `restoreOffice(prisma, id)` (`update where {id} data { softDelete: false, status: true, updatedAt: Date.now() }`).
- [ ] **Step 2 (service):** `listTrashService(ctx)` (enforce read like listOfficeTreeService; scope by officeIds when not admin) → `OfficeRow[]`; `restoreOfficeService(ctx, id)` (requireOfficeWrite(ctx,id); ensure it exists incl. soft-deleted via a findById-with-deleted; call restoreOffice; log). Add `findOfficeByIdIncludingDeleted(prisma,id)` to repo if needed for the existence check.
- [ ] **Step 3 (routes):** `GET /api/admin/offices/trash` → `json(await listTrashService(ctx))`; `POST /api/admin/offices/[id]/restore` → `json(await restoreOfficeService(ctx, params.id))`. Both `withAuth`; restore is a mutation (CSRF auto). Use `export const runtime='nodejs'; export const dynamic='force-dynamic';`.
- [ ] **Step 4 (client):** add `getTrash(): Promise<OfficeRow[]>` (GET) and `restoreOffice(id): Promise<OfficeRow>` (POST, csrf) to `lib/api/office.ts`.
- [ ] **Step 5 (tests):** extend `office.service.test.ts` — listTrashService returns only soft-deleted; restoreOfficeService flips softDelete=false/status=true and 404s when missing.
- [ ] **Step 6:** typecheck 0; office tests green; commit `feat(offices): trash list + restore (repo, service, routes, client)`.

## Task 2: Stats endpoint (real counts + AI spend)

**Files:** create `app/api/admin/offices/[id]/stats/route.ts`; add `getOfficeStats` service (in office.service.ts or a new `office-stats.service.ts`); client `getOfficeStats`.

- [ ] **Step 1 (service):** `getOfficeStatsService(ctx, id): Promise<OfficeStats>` where `OfficeStats = { beneficiaryCount: number; documentCount: number; aiUsageCurrentMonthUsd: number; aiMonthlyLimitUsd: number }`. Enforce read scope on the office. Implement with `Promise.all`: `prisma.beneficiary.count({ where: { officeId: id, softDelete: false } })`, `prisma.dms.count({ where: { officeId: id, softDelete: false } })`, a `$queryRaw` on `ai_spend_monthly` for current month (`SELECT usd_estimate FROM ai_spend_monthly WHERE office_id=${id} AND month=date_trunc('month', now())`) → number (0 if none), and `office.aiMonthlyLimitUsd` from findById. Define `OfficeStats` in a shared place (e.g. `server/http/schemas/office.ts` type or office.service.ts) and mirror in client `lib/api/office.ts`.
- [ ] **Step 2 (route):** `GET /api/admin/offices/[id]/stats` → `json(await getOfficeStatsService(ctx, params.id))`. withAuth.
- [ ] **Step 3 (client):** `getOfficeStats(id): Promise<OfficeStats>` (+ `OfficeStats` interface).
- [ ] **Step 4 (tests):** service test mocking prisma counts + raw query.
- [ ] **Step 5:** typecheck 0; tests green; commit `feat(offices): office stats endpoint (beneficiaries, documents, AI spend)`.

## Task 3: AI endpoints — Fill GPS + Standardize Address (real)

**Files:** create `server/ai/prompts/office-address.ts`, `server/services/office-ai.service.ts`, `app/api/ai/office-gps/route.ts`, `app/api/ai/office-standardize-address/route.ts`; add Zod input schemas; client `fillOfficeGps`, `standardizeOfficeAddress`. Read `app/api/ai/suggest/route.ts` + `server/services/ai.service.ts` + `server/ai/prompts/auto-suggest.ts` + `server/services/geocoding.service.ts` first.

- [ ] **Step 1 (prompts/schemas):** `office-address.ts` — system+user prompt + Zod `addressStandardizeOutputSchema = z.object({ addressStreet, addressPostalCode, addressCity, addressCountry }).partial()`. Add input schemas to `server/http/schemas/ai.ts` (or a new schemas file): `officeGpsInputSchema = z.object({ address: z.string().optional(), cityCt: z.string().optional(), countryCt: z.string().optional(), regionCt: z.string().optional() }).strict()` and `officeStandardizeInputSchema = z.object({ address: z.string().min(1).max(2000) }).strict()`.
- [ ] **Step 2 (service):** `office-ai.service.ts`:
  - `officeFillGps(ctx, roles, input): Promise<{ gpsCoordinates: string }>` — require at least one of address/cityCt/countryCt (else throw BadRequestError('missing_info')); build a query string; call `geocode(ctx, query)` (real geocoding) → if it returns coords, format `"lat,lng"`; if geocode yields nothing, fall back to `llm().complete({json:true})` asking for approximate coords; validate the `"lat,lng"` shape; throw BadRequestError('gps_unresolved') if none. Log via the existing prompt-log pattern when the LLM is used.
  - `officeStandardizeAddress(ctx, roles, input): Promise<{ addressStreet?,addressPostalCode?,addressCity?,addressCountry? }>` — `llm().complete({ system, user: userPrompt(address), json:true })`, `tryExtractJson`, validate with the Zod output schema, log to ai_prompt_log. Throw BadRequestError('ai_invalid_response') on parse/validation failure.
  - Both gate on ACL (write perms) per spec §6.3.
- [ ] **Step 3 (routes):** mirror `ai/suggest/route.ts`: `POST` `withAuth` → `await checkAiUserRate(claims.sub); await checkAiBudget(ctx);` → parse input → call service → json. Files `app/api/ai/office-gps/route.ts`, `app/api/ai/office-standardize-address/route.ts`.
- [ ] **Step 4 (client):** `fillOfficeGps(input): Promise<{gpsCoordinates:string}>`, `standardizeOfficeAddress(input): Promise<{addressStreet?,...}>` (POST, csrf) in lib/api/office.ts.
- [ ] **Step 5 (tests):** unit test office-ai.service mocking `llm`/`geocode` (success + missing-info + invalid-response).
- [ ] **Step 6:** typecheck 0; tests green; commit `feat(offices): AI GPS autofill + address standardization endpoints`.

---

## PART B — UI

## Task 4: HoursEditor + IconPicker (form sub-components)

**Files:** create `components/offices/HoursEditor.tsx`, `components/offices/IconPicker.tsx`. Port from `offices-form.jsx` / `offices-components.jsx`, spec §12.2 (HoursEditor) + §9.3 (IconPicker, 40 emojis).

- [ ] HoursEditor: `value: OperatingHours[]`, `onChange`; ≤7 rows; each row Days input + Open/Close time inputs + trash btn; "+ Add hours" disabled at 7; empty → "No hours configured." Per §12.2.
- [ ] IconPicker: trigger showing selected emoji or "—" + clear ✕; popup grid 10×4 of the 40 emojis (§9.3); click selects + closes; click-outside closes. `value`, `onChange`.
- [ ] typecheck 0; commit `feat(offices): HoursEditor + IconPicker form components`.

## Task 5: OfficeForm rebuild — 3 tabs + AI buttons + HoursEditor + IconPicker

**Files:** modify `components/offices/OfficeForm.tsx`; optionally split into `OfficeFormIdentity/Location/Contact.tsx`. Port from `offices-form.jsx`, spec §9. Keep RHF + zodResolver(officeCreate/Update schema) + the existing modal/full-page shells + dirty guard + create/update mutations.

- [ ] Custom 3-tab nav (Identity/Location/Contact) with per-tab error dots; on code error switch to Identity. Identity: code(upper,mono,regex)/name/parentId(create)|status(edit)/typeId(enum dropdown via OFFICE_TYPE_OPTIONS)/icon(IconPicker). Location: country/region/city/gps + **Fill GPS** button (calls `fillOfficeGps`, loading state, AI badge 3s) + address textarea + **Standardize** button (calls `standardizeOfficeAddress`, fills the 4 structured fields, fadeIn section, AI badge) . Contact: phone/HoursEditor/notes. Remove the Phase-2 `// TODO(phase4)` shims (hours now structured; typeId now enum dropdown). Wire `hours` as `OperatingHours[]` in the payload again.
- [ ] Update `OfficeForm.test.tsx` for the new structure (tabs, typeId enum, hours editor presence); keep tests green.
- [ ] typecheck 0; office tests green; commit `feat(offices): OfficeForm 3-tab layout with IconPicker, HoursEditor, AI buttons`.

## Task 6: Detail page — stats, hours, sub-offices, parent link, restore

**Files:** modify `app/(dashboard)/admin/offices/[id]/page.tsx`; create `components/offices/OfficeStats.tsx` (+ AiProgressBar). Port from `offices-detail.jsx`, spec §10.

- [ ] Hero: emoji + title + StatusBadge + TypeBadge + CodeBadge + Edit|Restore + Back + parent link (blue, → parent). General Info grid (reuse DetailRow). Statistics card: `OfficeStats` fetches `getOfficeStats(id)` (skeleton then data); `AiProgressBar` color thresholds (blue<70/amber<90/red). Sub-offices card (≤6 children + "+N more"). Operating Hours via `HoursDisplay`. Keep the existing audit history. Soft-deleted → "Deleted" badge + Restore button (calls `restoreOffice`, toast, navigate back).
- [ ] typecheck 0; commit `feat(offices): detail page stats, hours, sub-offices, parent link, restore`.

## Task 7: Trash page

**Files:** create `app/(dashboard)/admin/offices/trash/page.tsx` (+ a client component). Port from `offices-detail.jsx` trash section, spec §11.

- [ ] Breadcrumb + Back to offices. Empty state (🗑️ + message). Table (Name/Code/Type/Deleted date/Restore) via `getTrash`. Restore button → `restoreOffice` (one-at-a-time disabled), toast, refetch. Add a "Trash" entry point + deleted-count badge in the offices page header.
- [ ] typecheck 0; commit `feat(offices): trash page with restore`.

## Task 8: Map view + Tree/Map toggle

**Files:** add `leaflet` (+ `@types/leaflet`) to apps/web deps; create `app/(dashboard)/admin/offices/office-map-client.tsx`; modify `office-page-client.tsx` (Tree/Map toggle) + `page.tsx` if needed. Port from `offices-map.jsx`, spec §8.

- [ ] Add leaflet dep; `pnpm install`. Map client is client-only (dynamic import / no SSR; load Leaflet CSS). Sidebar (264px: search + GPS office list) + map; custom divIcon pins colored by type; popups with "View details" → detail; flyTo on sidebar select; fitBounds / `[20,0]` z2 empty state + "no GPS" banner. Clusters via `leaflet.markercluster` (optional; degrade gracefully if not added).
- [ ] `office-page-client.tsx`: replace the tree-only passthrough with a Tree/Map `SelectButton` toggle rendering `<OfficeTreeClient/>` or `<OfficeMapClient/>`.
- [ ] typecheck 0; commit `feat(offices): Leaflet map view + Tree/Map toggle`.

## Task 9: Phase 4 gate

- [ ] web+worker typecheck 0/pass; all office Vitest green; lint no new; manual smoke (form tabs + AI buttons, detail stats, trash restore, map). Commit fixups.

---

## Self-Review notes (author)
- Spec coverage: §9 form (T4/T5), §10 detail (T6), §11 trash (T7), §8 map (T8), §6 AI (T3), stats (T2), trash/restore (T1), §12 shared (T4 + Phase 3). 
- Backend-first so UI tasks have real endpoints. AI uses real `llm()`/`geocode()` + budget/rate gates + ai_prompt_log (per locked "real integration" decision).
- Gate = web typecheck 0 (post-Zod-fix baseline). Leaflet is the only new dep (allowed per rules; noted).
- Map clustering optional (prototype omits; functionality-reference wants) — include if leaflet.markercluster installs cleanly, else ship without and note.
