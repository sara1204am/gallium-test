# Offices Module — Full Refactor Design (reconciled spec)

> Date: 2026-06-01 · Module: `apps/web` `/admin/offices` · Author: Abel + orchestrator
> This is the authoritative, reconciled design. It merges the two source specs in
> `tmp/offices/` with the **actual** codebase state and the locked decisions below.
> Source specs (read for full UI/test detail, do not re-derive):
> - `tmp/offices/office/offices-spec.md` — HTML prototype (UI/visual source of truth)
> - `tmp/offices/office/offices-functionality-reference.md` — production architecture/data source of truth
> - Prototype visuals: `tmp/offices/office/screenshots/*.png`

## 1. Locked decisions

1. **Hybrid precedence.** Prototype (`offices-spec.md`) governs UI/UX & visual tokens.
   Functionality-reference governs server architecture, data model, ACL, integrations.
2. **In-place.** Module stays at route `/admin/offices` and API `/api/admin/offices`
   (NOT moved to top-level `/offices`). The global Gallium **AppShell sidebar is kept** —
   we only rebuild the offices *content area* to the prototype's visual spec. All spec
   references to `/offices` and `/api/offices` are remapped to the `/admin/...` paths.
3. **Full 5-phase refactor incl. destructive Prisma migration.** A separate explicit
   confirmation is required before running `prisma migrate` / `db:reset` (see §11).
4. **Real AI + real stats** (no mocks).
5. **Spec-faithful deviations from "keep working code" (user choice):**
   - **Delete** `office_ai_settings` entirely (table + repo + `/api/admin/ai-settings` + SSE + admin UI + Redis pub/sub).
   - **Audit → synchronous** for `office` (drop BullMQ from the office audit path).
   - **Remove** `office.objectField` and update `apps/worker reportable-schema.ts`.
   - **`office.updatedAt` stays `Float`** (epoch ms). Reverted from the earlier DateTime
     decision: `.claude/rules/prisma.md` mandates keeping `updatedAt: Float` as a repo-wide
     legacy convention (e.g. `user_office.updatedAt` is also `Float`); migrating office alone
     would create schema inconsistency. The repo keeps writing `Date.now()`.

## 2. Current state (verified)

- Stack: Next.js 15, React 19, PrimeReact 10.8.5, RHF 7, Zod 3, TanStack Query 5. **Leaflet not installed.**
- Existing UI (`app/(dashboard)/admin/offices/`): `page.tsx`, `office-page-client.tsx` (tree/**list** toggle),
  `office-tree-client.tsx` (423 l. — has DnD + root drop zone + context menu Edit/Add child/Delete; **no** search/quick-add/preview/skeleton),
  `office-list-client.tsx` + `_browser-schema.tsx` (DataBrowser), `[id]/page.tsx` (detail + history; **no** stats/hours/sub-offices/restore),
  `new`/`[id]/edit` full-page + `@modal/(.)admin/offices/...` intercepted modals.
- `components/offices/OfficeForm.tsx` (351 l.) — **3 fieldsets** (Identity/Location/Contact), RHF+Zod, TanStack mutation; **no** tabs, AI buttons, HoursEditor.
- Server: `office.service.ts`, `office.repository.ts` (in-memory tree build, recursive CTEs `getAncestorIds`/`getOfficeIdsWithDescendants`, cursor pagination, softDelete filtering), `http/schemas/office.ts` (`.strict()` Zod), `auth/office-scope.ts`.
- API: `/api/admin/offices` (GET tree/list, POST), `/[id]` (GET/PUT/DELETE soft-delete), `/[id]/move`, `/[id]/history`, `/admin/users/[id]/offices`.
- Infra to reuse: `withAuth` + CSRF (auto on mutations), `HttpError` subclasses → `fromHttpError`, Casbin `enforce`/`requireOfficeWrite`/`resolveOfficeScope`/`narrowOfficeScope`, `prisma` singleton (`@/server/prisma`, `ctx.prisma`), `llm()` (`@/server/ai/client`, `json:true`), `geocode()` (`@/server/services/geocoding.service`), `checkAiBudget`/`checkAiUserRate`, `ai_prompt_log` + `ai_spend_monthly` MV.
- Office model today: `typeId String?`, `hours String? @db.VarChar(50)`, `objectField Json?`, `softDelete Boolean?`, `status Boolean?`, `updatedAt Float @default(10)`, **no** `addressStreet/PostalCode/City/Country`.
- Seed creates only 3 offices (HQ, NORTH, SOUTH); `typeId`/`hours` all null; `updatedAt: Date.now()`.
- E2E: Playwright, `e2e/offices.spec.ts` (4 tests, currently failing), `auth.setup.ts` (admin@ga10.local / Admin123!Admin), webServer `pnpm dev` on :3000, serial.
- i18n: next-intl, 7 locales (`apps/web/messages/*.json`), `pnpm i18n:sync`. CLAUDE.md mandates all strings via `useTranslations`.
- knip does NOT enforce orphan-file removal → manual import cleanup required after deletions.

## 3. Architecture

- Keep the layered flow: client API (`lib/api/office.ts`) → route (`withAuth`+CSRF+Zod) → service (ACL + business logic) → repository (Prisma + CTEs) → Postgres → audit.
- Reuse all existing infra in §2; add only what is missing.
- Add Redis tree cache (`office:tree`, TTL 300s, invalidate on every write) per functionality-reference §13.3. Lazy-loading hybrid: if `COUNT(*) where softDelete=false >= OFFICE_TREE_LAZY_THRESHOLD` (env, default 200) return roots only and serve children via `/children`.
- WebSocket `subscribe:office` stays **defined but dormant** (both specs ultimately agree it's not wired in UI). Out of scope here; document only.

## 4. Data model & migration (Phase 2)

New enum + office changes in `prisma/schema.prisma`:
```prisma
enum OfficeType { HQ REGIONAL_OFFICE HOSPITAL CLINIC PHARMACY LABORATORY ADMINISTRATIVE WAREHOUSE FIELD_OFFICE OTHER }

model office {
  // ...
  typeId            OfficeType?  @map("type_id")          // String -> enum (stays nullable)
  hours             Json?                                  // VarChar(50) -> Json (OperatingHours[])
  addressStreet     String?  @map("address_street")      @db.VarChar(200)   // NEW
  addressPostalCode String?  @map("address_postal_code") @db.VarChar(20)    // NEW
  addressCity       String?  @map("address_city")        @db.VarChar(100)   // NEW
  addressCountry    String?  @map("address_country")     @db.VarChar(100)   // NEW
  softDelete        Boolean  @default(false) @map("soft_delete")  // nullable -> NOT NULL
  status            Boolean  @default(true)                        // nullable -> NOT NULL
  updatedAt         Float    @default(10) @map("updated_at")        // UNCHANGED (repo-wide Float convention)
  // objectField REMOVED
}
```
Migration SQL (single migration `refactor_office_model`, template = `translation_manager_rebuild`):
```sql
CREATE TYPE "OfficeType" AS ENUM ('HQ','REGIONAL_OFFICE','HOSPITAL','CLINIC','PHARMACY','LABORATORY','ADMINISTRATIVE','WAREHOUSE','FIELD_OFFICE','OTHER');
-- typeId: existing values all NULL → cast is a no-op; keep nullable
ALTER TABLE office ALTER COLUMN type_id TYPE "OfficeType" USING (type_id::"OfficeType");
-- hours: VarChar(50) → Json. Existing all NULL; best-effort wrap non-null free text
ALTER TABLE office ALTER COLUMN hours TYPE jsonb USING (
  CASE WHEN hours IS NULL OR hours = '' THEN NULL
       ELSE jsonb_build_array(jsonb_build_object('days', hours, 'openTime', '', 'closeTime', '')) END);
ALTER TABLE office ADD COLUMN address_street varchar(200), ADD COLUMN address_postal_code varchar(20),
  ADD COLUMN address_city varchar(100), ADD COLUMN address_country varchar(100);
UPDATE office SET soft_delete = false WHERE soft_delete IS NULL;
UPDATE office SET status = true WHERE status IS NULL;
ALTER TABLE office ALTER COLUMN soft_delete SET NOT NULL, ALTER COLUMN status SET NOT NULL;
-- updatedAt stays Float (no change)
ALTER TABLE office DROP COLUMN object_field;
```
Code follow-ups: keep manual `updatedAt: Date.now()` writes (Float convention); update `OfficeRow`/Zod (`hours` → `OperatingHours[]`, `typeId` → enum, +4 address fields, +`aiMonthlyLimitUsd`); update `reportable-schema.ts` (drop `objectField`, set `typeId` enum); seed gains sample `typeId`/`hours`/coords so Map/Tree badges render.

`OperatingHours = { days: string; openTime: string; closeTime: string }` (Zod: `openTime/closeTime` regex `^\d{2}:\d{2}$`).

## 5. office_ai_settings removal (Phase 1)

Safe & isolated (runtime never consults overrides). **Delete:** `server/repositories/office-ai-settings.repository.ts`, `server/http/schemas/ai-settings.ts`, `app/api/admin/ai-settings/route.ts` + `.../events/route.ts` (dir), `app/(dashboard)/admin/settings/ai/page.tsx` + `ai-settings-client.tsx` (dir). **Edit:** `schema.prisma` (drop `office_ai_settings` model + `ai_capability.overrides` relation), `app/(dashboard)/admin/page.tsx` (remove `/admin/ai-settings` nav link), 7 message files (remove `adminPages.settings.ai*` + `adminPages.index.sections.aiSettings`), `docs/project-intelligence/business-domain.md`+`business-tech-bridge.md`. **Migration:** drop table + FK + indexes. Capability resolution falls back to `ai_capability.defaultEnabled` (already the behavior). Verify zero dangling imports (knip won't catch).

## 6. Audit → synchronous for office (Phase 1)

Today: `prisma-audit.ts` extension enqueues to `entityAuditQueue` (BullMQ) → `apps/worker entity-audit.job.ts` writes `entity_audit_log`. Change: for `model === 'office'`, write `entity_audit_log` **synchronously within the request** (direct `prisma.entity_audit_log.create`) instead of enqueueing. Keep other models on BullMQ. Keep `office` in `AUDITED_MODELS`. `/[id]/history` already reads `entity_audit_log` directly — unchanged. Verify worker still builds with office path removed from its concern.

## 7. API endpoints (all under `/api/admin/offices`)

Keep: `GET ?tree=1|?cursor&limit&search`, `POST`, `GET/PUT/DELETE [id]`, `PUT [id]/move`, `GET [id]/history`.
Add (route skeleton = `withAuth` + Zod + service, CSRF auto on mutations):
- `GET [id]/children?parentId=` — direct children (lazy-loading).
- `GET trash` — offices `softDelete=true` (admin/scope-checked).
- `POST [id]/restore` — set `softDelete=false`, `status=true`.
- `GET [id]/stats` — `{ beneficiaryCount, documentCount, aiUsageCurrentMonthUsd, aiMonthlyLimitUsd }`.
- `POST /api/ai/office-gps` — `{address?,cityCt?,countryCt?,regionCt?}` → `{gpsCoordinates}`.
- `POST /api/ai/office-standardize-address` — `{address}` → `{addressStreet?,addressPostalCode?,addressCity?,addressCountry?}`.
Error codes reuse existing: `code_taken`(409), `parent_not_found`(404), `cycle_detected`(422/400), `not_found`(404), `forbidden`(403), `invalid`(400).

## 8. UI (hybrid: prototype visuals, inside existing AppShell)

Tokens, exact layouts, states, and all 22 TC-F / 14 TC-U cases: follow `offices-spec.md` §4–§12,§16–§19 verbatim (remap routes to `/admin/offices`). Use PrimeReact components already in the app. All strings via `useTranslations` (add keys to en.json + `pnpm i18n:sync`).

- **Page shell / PageHeader:** title "Offices" + active-count badge; actions = Tree/Map `SelectButton`, Trash button (+deleted-count badge), Add office. Replaces current tree/**list** toggle with tree/**map**.
- **Tree** (`office-tree-client.tsx` split into `components/TreeNode.tsx`, `TreeNodeActions.tsx`, `TreeSearch.tsx`, `hooks/useTreeState.ts`): keep existing DnD + root drop zone; ADD toolbar (search + `/` shortcut + count + Collapse/Expand all), client-side search w/ ancestor auto-expand + filter banner, `NodePreviewDialog` on row click, context menu 5 items (Edit, Add child, Quick-add, View detail, Delete-danger), `QuickAddDialog`, `SkeletonRows` loading, empty/error states, auto-expand depth 2. Delete uses `PRConfirmDialog` (never `window.confirm`).
- **Map** (`office-map-client.tsx`): add `leaflet` dep; client-only (dynamic import, no SSR). Sidebar (264px, search + GPS list) + Leaflet map, custom `divIcon` pins colored by type, popups w/ "View details", `flyTo` on select, fitBounds/`[20,0]` z2 empty state. Clusters: prototype omits them; functionality-reference wants them → include via `leaflet.markercluster` (additive, matches functionality-reference; degrade gracefully).
- **Form** (`OfficeForm.tsx` orchestrator + `OfficeFormIdentity/Location/Contact.tsx`, `HoursEditor.tsx`, `IconPicker`): convert fieldsets → **3 custom tabs** with per-tab error dots; keep RHF+Zod+mutation + dirty guard + Modal/FullPage shells. Identity: code(upper, mono, regex)/name/parentId(create)|status(edit)/typeId(enum dropdown)/icon(IconPicker 40 emojis). Location: country/region/city/gps + **Fill GPS** + address textarea + **Standardize** + structured-address section (fadeIn, "AI" badge 3s). Contact: phone/`HoursEditor`(≤7 rows)/notes. On code error → switch to Identity tab.
- **Detail** (`[id]/page.tsx` + `OfficeStats.tsx`, `HoursDisplay`): hero (icon/title/StatusBadge/TypeBadge/CodeBadge/Edit|Restore/Back + parent link), General Info grid, Statistics card (real fetch, skeleton, `AiProgressBar` color thresholds), Sub-offices (≤6), Operating Hours table, lazy Audit History timeline, soft-deleted → "Deleted" badge + Restore.
- **Trash** (`trash/page.tsx`): empty state + simple table (Name/Code/Type/Deleted/Restore), single-at-a-time restore, toast.
- **Shared components** per `offices-spec.md` §12: TypeBadge, CodeBadge, StatusBadge/StatusDot, AiProgressBar, ErrorBanner, AppToast (`window.showToast`), Field/Btn wrappers, SkeletonRows.

## 9. AI + stats (real)

- `server/services/office-ai.service.ts` + `server/ai/prompts/office-address.ts` (system+user+Zod out). Standardize → `llm().complete({system,user,json:true})`, `tryExtractJson`, validate, log to `ai_prompt_log`. GPS → prefer `geocode()` (real geocoding) from `geocoding.service.ts`; fall back to LLM estimate. Both routes: `checkAiUserRate(claims.sub)` + `checkAiBudget(ctx)` first; gate on write perms.
- Stats service: `prisma.beneficiary.count({where:{officeId,softDelete:false}})`, `prisma.dms.count({where:{officeId,softDelete:false}})` (DMS_ENTITY_KINDS includes `office`), current-month spend from `ai_spend_monthly` view, `office.aiMonthlyLimitUsd`.

## 10. Testing

- **Vitest:** extend `office.service.test.ts` (children/trash/restore/stats, enum/json mapping); add `office-ai.service` tests (mock `llm`/`geocode`); update `OfficeForm.test.tsx` for tabs/AI/HoursEditor.
- **Playwright:** rewrite `e2e/offices.spec.ts` covering TC-F01..F22 + TC-U cases adapted to `/admin/offices` and the real auth flow. Use real seeded admin. Visual fidelity checks via screenshots vs prototype where practical.
- Gates: `pnpm typecheck`, `pnpm lint`, `pnpm test`, `pnpm --filter @ga10/web test:e2e` all green; `pnpm knip:check` for orphans.

## 11. Risks & confirmation gates

- **DB migration is destructive-ish** (column type changes, drop columns/table). Requires explicit user OK before `prisma migrate dev` and before any `db:reset`/`db:seed`. Will run `--create-only` first, review SQL, then apply.
- Removing `office_ai_settings` deletes an admin feature (intended). Pre-drop audit query optional.
- `leaflet` adds a dependency (noted, no decision needed per project rules).
- Worker rebuild after audit-path + reportable-schema edits.

## 12. Phase plan (verifiable milestones)

- **P1 Cleanup:** delete office_ai_settings stack; remove list view + `_browser-schema` + `office-page-client` (replace with tree/map shell); audit→sync for office; remove `objectField` (schema + reportable-schema). Build + tests green.
- **P2 Data model:** enum + hours Json + 4 address cols + non-null + updatedAt DateTime; migration (`--create-only` → confirm → apply); update Zod/`OfficeRow`/repo/seed. Build + migrate + seed green.
- **P3 Tree:** toolbar/search/quick-add/preview/context-menu/skeletons/lazy+cache; component split. 
- **P4 Form/Detail/Trash/Map + AI/stats:** tabs+IconPicker+HoursEditor+AI buttons; detail stats/hours/sub-offices/restore; trash; Leaflet map; AI + stats endpoints/services.
- **P5 Tests & polish:** Vitest + Playwright suites, i18n sync (7 locales), cross-module checks (DMS link, RecipientPicker, reports), knip, update local `AGENTS.md`.

Each phase runs via specialized subagents (UI / logic / integration / tests) and must pass its gate before the next.
