# Offices module — improvements plan

**Date:** 2026-06-15
**Branch:** `feat/offices-improvements`
**Module:** `/admin/offices` (`apps/web/src/app/(dashboard)/admin/offices/*`, `apps/web/src/components/offices/*`, server `office.service.ts` / `office.repository.ts`)

Covers the 5 task requirements + the review observation list. Phases are ordered least→most invasive and are independently shippable. Each phase ends with verification commands. All `file:line` references were cross-checked against current code via an adversarial audit on 2026-06-15.

---

## Findings (current state)

- **Two edit entry points exist**: full-page fallback `admin/offices/[id]/edit/page.tsx` and intercepting modal `@modal/(.)admin/offices/[id]/edit/page.tsx`. Both render the same `<OfficeForm>`. `office-tree-client.tsx` `handleEdit` and the detail-page "Edit" button both `router.push('/admin/offices/${id}/edit')`.
- **AI budget is wired end-to-end**, not just visual: DB column `office.aiMonthlyLimitUsd` + the `ai_spend_monthly` view; `checkAiBudget()` enforcement; `getOfficeStatsService` AI fields surfaced in `OfficeStats.tsx` + `NodePreviewDialog.tsx`; admin route `api/admin/ai-budget`; worker scheduler `ai-spend-refresh.ts`.
- **`OfficeStats`** shows only beneficiaries + documents counts (+ the AI bar). The detail page has no list of related records.
- **Models carrying `officeId`** (candidates for "related tables"): `beneficiary`, `dms` (documents), `user_office` (users), `catalog`, `data_import_template`, `contact`, plus internal ones.
- **No disable/delete guard**: `updateOfficeService` flips `status` and `deleteOfficeService` soft-deletes with no relation/child check.
- **Large i18n gap** in `offices.form.*`: the static fallback `messages/en.json` block (`5356-5402`) is stale and missing most keys `OfficeForm.tsx` references — why `iconHint`/`addressStandardized` render as raw keys (full list in Appendix A).
- **Detail page is not React-Query-backed**: `[id]/page.tsx` fetches with `useState`+`useEffect`, so `OfficeForm`'s `invalidateQueries` on save never refreshes it — the "save doesn't update the detail" bug.
- **Style shorthand warning** source: `office-tree-client.tsx` `styles.rootZone` sets `border:` (shorthand) while `styles.rootZoneActive` overrides `borderColor:` — React warns when both merge.

---

## Traceability — each requirement / observation → phase

**Task requirements:**

| # | Requirement | Phase |
|---|---|---|
| R1 | Remove the edit route, edit only in a modal | 6 |
| R2 | Remove the AI budget (not just visual) | 5 |
| R3 | Office profile shows tables related by `officeId` ("statistics") | 3 |
| R4 | Add missing translations + UI/UX review, easy to use | 2 |
| R5 | Cannot disable offices with users/beneficiaries; define when allowed | 4 |

**Review observations:**

| Observation | Phase |
|---|---|
| "Full detail" click → add loading indicator | 1.3 |
| `offices.form.fields.iconHint` untranslated | 2 + Appendix A |
| Code & display name: white or disabled in edit? | 1.4 |
| Save toast (`toasts.saved`) untranslated | 2 + Appendix A |
| Detail doesn't refresh after save | 1.1 |
| `offices.form.toasts.addressStandardized` untranslated | 2 + Appendix A |
| "Some fields are invalid…" spurious error | 1.5 |
| `borderColor`/`border` shorthand-mix warning | 1.2 |
| Many missing translations (labels & messages) | 2 |
| "Drop here to move to top level" → in-tree DnD | 7 |
| "Anything else to improve?" | 8 |

---

## Decisions (resolved 2026-06-15)

Both required user sign-off; both now decided. Full rationale + blast radius live inline in the owning phase.

| ID | Decision | Verdict | Owner |
|---|---|---|---|
| **D1** | AI-budget removal scope | **Full removal** of the office-coupled budget system (keep independent `ai_prompt_log`). Destructive migration. | Phase 5 |
| **D2** | Edit-route removal approach | **Option (b): literal route removal** — delete both edit files, controlled `AppDialog`. | Phase 6 |
| **D3** | Disabling an office with active child offices | **Block** if it has active direct children (subtree disables bottom-up). | Phase 4 |

---

## Phase 1 — Quick fixes (bugs + UX papercuts)

1. **Save doesn't refresh detail** — `[id]/page.tsx` fetches the row with `useState`+`useEffect`+`getOffice` (`:63,84-105`) **and** resolves parent + sub-offices via a SECOND manual `useEffect`+`getOfficeTree()` (`:108-121`) — neither uses react-query, so `OfficeForm`'s `invalidateQueries(['office', id])`/`['office-tree']` (`OfficeForm.tsx:245,247`) never refreshes this page. Convert **BOTH** fetches: `useQuery(['office', id], () => getOffice(id))` for the row AND `useQuery(['office-tree'], getOfficeTree)` (then derive parent/children with the existing `findNodeAndParent`). Converting only the row would leave Sub-offices/Parent stale after an edit or move. Keep history lazy-load as-is.
2. **Style shorthand warning** — in `office-tree-client.tsx`, change `styles.rootZone` to longhand `borderWidth/borderStyle/borderColor` (not the `border` shorthand) so `rootZoneActive` overriding `borderColor` no longer mixes shorthand+longhand. (Audited: `TreeNode.tsx` and `offices.css` are clean — the rootZone is the only source.)
3. **Full-detail loader** — "Full details" (`NodePreviewDialog`) and tree "View detail" navigate to the detail page; replace the plain `t('detail.loading')` text in `[id]/page.tsx` with a skeleton/spinner (reuse `SkeletonRows` or a card skeleton) for visible feedback on click.
4. **Code / Display name in edit** — render `code` read-only in edit mode (it's the stable key; mutable server-side but rarely changed): disabled/`readOnly` style + hint. `name` stays editable. Low-risk; matches the "white or disabled in edit" observation.
5. **"Some fields are invalid" spurious error — root cause (corrected after verification)** — the client `hoursSchema` (`OfficeForm.tsx:42-46`) validates `openTime`/`closeTime` as `z.string().max(20)` and `days` as `max(50)`, but the server `operatingHoursSchema` (`schemas/office.ts:4-8`) requires `openTime`/`closeTime` matching `^\d{2}:\d{2}$` and `days.min(1)`. **Note — `HoursEditor` ALREADY uses `input type="time"`** (`HoursEditor.tsx:70,80`), so a value like "9-18" is NOT reachable through the UI. The real gaps are: (a) **empty `days`** (passes client `max(50)`, fails server `min(1)`), and (b) a **blank** time input emits `''` (fails the HH:MM regex). The server returns `ValidationError` code `invalid` → the form shows "Some fields are invalid" with no field marked. Fix: align the client `hoursSchema` to the server (`days.min(1)` + HH:MM regex) so RHF marks the field, AND make `HoursEditor`/the submit require non-empty `days`/times (or drop incomplete rows before submit). Also confirm no other optional field violates the server's `.strict()`.

**Verify:** `pnpm --filter @ga10/web typecheck`; edit an office in the modal → detail updates without a manual refresh; save with an incomplete hours row → field-level error (not "Some fields are invalid"); no shorthand warning in the console.

---

## Phase 2 — i18n completion (offices.form.* + audit)

**Pre-flight (verified exhaustive diff):** exactly **32 keys** are missing from the static fallback — 30 in `OfficeForm.tsx` (namespace `offices.form`; the block at `en.json:5356-5402` is stale: still has `*Group` + bare `fields.*`, lacks `tabs.*`/`ai.*`/`toasts.*`/placeholders) and 2 from a **wrong-namespace bug** in `office-map-client.tsx`. Full list in Appendix A. `es.json` mirrors the same gaps; all 7 locales affected. No opaque/computed keys → the list is complete and static-checkable.

1. **Fix the namespace bug first** (`office-map-client.tsx:192-193`): it calls `tOffices('statusActive'/'statusInactive')` bound to top-level `offices`, but those strings only exist under `dashboardPages.offices.statusActive/Inactive`. Rebind that `useTranslations` to `dashboardPages.offices` or add the two keys to `offices`. (A real bug, not just a missing key.)
2. Add the 30 `offices.form.*` keys (Appendix A) to `messages/en.json`, then `pnpm --filter @ga10/web i18n:sync` to seed the other 6 locales with `[TODO]`; fill es (primary) at minimum.
3. Because the live value is DB-first (i18n rule), also create the new keys in `/admin/translations` and **Publish** — otherwise only the build fallback resolves them. Flag this in the change description.
4. (Optional cleanup) remove the dead keys in Appendix A — but keep `offices.modal.createTitle/editTitle` (consumed by the `@modal` interceptor).
5. UI/UX polish pass (R4): consistent field hints, tab required-field affordances, legible `ai.*` badges. (The spurious "invalid" error is fixed in Phase 1.5, not here.)

**Verify:** `pnpm --filter @ga10/web i18n:sync` clean; open create + edit modal in es → zero raw keys; map popup status labels localized; all toasts (`created`/`saved`/`addressStandardized`/`gpsFilled`/errors) localized.

---

## Phase 3 — Related tables on the office profile ("statistics")

Goal: on the office detail page, surface records of other tables that reference this office via `officeId`, the same way a beneficiary is linked.

**Pre-flight (verified feasibility per entity):**

| Entity | API filter by officeId? | Count by officeId? | "View all" link effort | Verdict |
|---|---|---|---|---|
| **beneficiary** | YES (`schemas/beneficiary.ts:59`, `beneficiary.repository.ts:71`) | YES (already in `getOfficeStatsService:268`) | LOW — list page just needs to read `?officeId` into filter | **v1** |
| **contact (address-book)** | YES (`schemas/address-book.ts:40`, `address-book.repository.ts:122`) | add trivial `address_book.count` | LOW — `address-book-client.tsx:605` `buildOpts` must include officeId | **v1** |
| **dms (documents)** | NO single-office param (scoped by caller's whole allowlist, `dms.service.ts:79`) | YES (already in `:269`) — **count box is free** | MEDIUM — add `officeId` to `api/dms/route.ts`+service+repo+lib+page | **v1 count box; link in v1.1** |
| **catalog** | NO (`api/catalogs/route.ts` takes no query) | none | HIGH (officeId nullable/often global) | **defer** |
| **users (user_office)** | NO (`schemas/admin-user.ts:36` no office filter) | none | HIGH (M-N relation `some` join) | **defer** |
| **data_import_template** | NO (scope-driven, admin-niche) | none | HIGH | **defer** |

**Gotcha:** *no list page currently reads `?officeId` from the URL* — even the LOW ones need a small client change to seed the param into existing filter state.

1. **Server:** add a `contact` count (and keep beneficiary + document counts) to `getOfficeStatsService` (or a new `getOfficeRelationsService` if it grows). Office read ACL is already enforced. Documents count is already there — no server change for that box. Adding fields to the stats DTO is non-breaking (verified: both consumers read only existing fields) — just keep the service interface (`office.service.ts:253`) and the client mirror (`office.ts:158`) in sync.
2. **Client:** turn the Statistics card into a "Related" section — a stat box per v1 entity + a "View all" link (beneficiaries `/beneficiaries?officeId={id}`, contacts `/address-book?officeId={id}`; documents = count box only until v1.1). Make `beneficiaries/page.tsx` + `address-book-client.tsx` read `?officeId` and seed the filter (APIs already filter).
3. Add i18n keys `dashboardPages.offices.stats.*` / `relations.*` (contacts, viewAll, empty-state) — DB-first.

**v1 scope (robust, low-risk): Beneficiaries + Contacts (link + count) + Documents (count box, link deferred).** Defer catalog/users/templates (each needs the filter built end-to-end + has modeling caveats).

**Verify:** create related rows for one office → detail shows correct counts; "View all" deep-links land on a pre-filtered list (beneficiaries, contacts).

---

## Phase 4 — Disable / delete guards

Requirement (R5): cannot disable an office that has related users or beneficiaries; define when disabling is allowed. **D3: also block when it has active child offices.**

**Pre-flight (verified flow):**
- Today **no guard exists**; disable/delete are both **soft** (column flip), so **no DB cascade ever fires** — related `user_office`/`beneficiary`/`dms`/`catalog` rows are left dangling-pointed at the disabled/trashed office.
- **Disabling/deleting an office does NOT currently rescope or lock out its users** — `office-scope.ts` → `getOfficeIdsWithDescendants` (`office.repository.ts:334`) selects without filtering `status`/`soft_delete`. So the guard is the *only* thing preventing orphaning — that's its rationale.
- Only **two** code paths touch this: `PUT …/[id]` → `updateOfficeService` and `DELETE …/[id]` → `deleteOfficeService`. `seed.ts` only upserts; no bulk `updateMany`/`deleteMany` exists. A guard in those two services covers 100%.
- `user_office` active signal: `{ softDelete:false, status:true }` (assign writes both; un-assign sets `softDelete:true`). All count where-clauses below verified valid against the Prisma models.

### 4.1 Server guard
In `updateOfficeService` (when `input.status === false` and `existing.status === true`) and in `deleteOfficeService` (before `softDeleteOffice`). **Compute ALL THREE counts and throw ONE structured error** (do NOT short-circuit on the first — the UI must show every blocker at once):

```ts
const [users, beneficiaries, children] = await Promise.all([
  ctx.prisma.user_office.count({ where: { officeId: id, softDelete: false, status: true } }),
  ctx.prisma.beneficiary.count({ where: { officeId: id, softDelete: false } }),
  ctx.prisma.office.count({ where: { officeDependencyId: id, softDelete: false, status: true } }), // D3
]);
if (users > 0 || beneficiaries > 0 || children > 0) {
  throw new ConflictError('office_has_dependents'); // counts: { users, beneficiaries, children }
}
```

**D3 (children):** a **direct-children** check is sufficient and is the right UX — to disable a child you'd be blocked by ITS children too, so the subtree disables bottom-up. No recursive descendant scan needed.

### ⚠️ 4.2 BLOCKER — `details` is STRIPPED in production
The breakdown UI (4.4) wants per-cause counts from the thrown error. **`error()` drops `details` in prod.** `response.ts:19-21` only serializes `details` into the JSON body when `env.NODE_ENV !== 'production'` (works in dev/test, dropped in prod). The rest of the chain is fine — `ConflictError`/`HttpError` store it (`errors.ts:5-14,46-50`), `withAuth`→`fromHttpError` forwards it (`with-auth.ts:129`), the client `ApiError` exposes `.details` (`lib/api/client.ts:7-11,104`; offices uses `lib/api/office.ts:28-29`). So the prod gate is the ONLY break.
**Required fix — pick one:**
- (preferred) carry the counts in a **prod-safe** field: extend `error()`/`fromHttpError` to whitelist a `counts`/`meta` field for this error code; OR
- rely on the **preventive** counts the client already fetched from the stats/relations endpoint (4.3/4.4) and treat the post-save error as a generic fallback.
**Do NOT assume `details` reaches prod clients.**

### 4.3 Allowed-when
Disable/delete is permitted only once users + beneficiaries (+ active child offices) are reassigned/removed. Document the rule in the module `AGENTS.md`.

### 4.4 Client — preventive (REQUIRED: the user must know BEFORE saving)
- Surface the **Users** and **Beneficiaries** counts in the Statistics card (beneficiaries already counted; add a cheap `user_office.count({ where:{ officeId:id, softDelete:false, status:true } })` to the stats service — a count only, not the HIGH-effort users *list* filter deferred in Phase 3).
- When users > 0 OR beneficiaries > 0 OR active children > 0: **disable the "Inactive" status option** in the `OfficeForm` dropdown, show a 🔒 affordance, and a tooltip reflecting the actual blocker. Same gating on the tree delete action.
- **Breakdown message (REQUIRED).** When blocked, render a multi-line breakdown listing ONLY the non-zero causes, e.g.:
  > **Cannot disable office.** This office has:
  > • 5 active users
  > • 12 beneficiaries
  > • 3 active sub-offices
  >
  > Reassign or disable these first.

  Use ICU-pluralized i18n keys (`offices.disableBlocked.users` = `{count, plural, one {# active user} other {# active users}}`, `.beneficiaries`, `.children`, plus `.title` + `.hint`) — never concatenate. Render it where the user acts (the 🔒 tooltip/popover AND the toast/inline error if they still try to save). Drive both from the same counts (per 4.2) so preventive + post-save show identical text.
- **Optional "View" links** per line (reuse Phase 3 deep-links: beneficiaries `/beneficiaries?officeId={id}`; child offices → expand/scroll in the tree; users link deferred). Counts + links is the v1 sweet spot.
- **Listing individual records by name** (the 5 users, 12 beneficiaries) is **possible but deferred** — needs the relations endpoint to return preview lists (Phase 3) and risks a long dialog. v1 shows counts + "View all" links.
- The backend guard stays authoritative; the client message is preventive + a mirror of the server counts.

**Verify:** extend `office.service.test.ts` (`updateOfficeService` + `deleteOfficeService` blocks; repo is mocked and `ctx.prisma` is `{}`, so mock `user_office.count`/`beneficiary.count`/`office.count` like the `ctxStats` pattern at L292-299): disable with beneficiaries → 409; disable with active users → 409; disable parent with active child → 409; disable leaf with no deps → ok; delete with active users → 409; delete empty → ok. `pnpm --filter @ga10/web test office`.

---

## Phase 5 — Remove AI budget (D1: full removal) — destructive migration

**Order: code first, DB last** (so the app never queries a dropped object at runtime). Verified blast radius:

1. **Server enforcement** — delete `ai-budget.service.ts`; remove the import + `await checkAiBudget(ctx)` from **all 10 callsites**: `api/ai/{voice-fill,suggest,explain,ask-document,anomaly-detect,contextual-help,office-standardize-address,office-gps}/route.ts`, `server/services/anonymizer.service.ts:167`, `api/reports/ai/suggest-layout/route.ts:140`; remove the `vi.mock('@/server/services/ai-budget.service')` in `suggest-layout/route.test.ts:85`.
2. **Admin route + UI** — delete `api/admin/ai-budget/route.ts`; in `admin/settings/ai/ai-settings-client.tsx` **surgically remove only the budget card** (`AiBudget` iface, `fetchBudget`, the parallel fetch, the budget JSX ~L152-196) — **keep** the AI-capability toggles (separate `/api/admin/ai-settings`). Remove the k6 check `scripts/k6/load-top20.js:113-114`.
3. **Office stats** — drop `aiUsageCurrentMonthUsd` + `aiMonthlyLimitUsd` from the `OfficeStats` iface (`office.service.ts:253-258`, return at `:277,283`) + the `ai_spend_monthly` `$queryRaw` (`:271`); update the client mirror `lib/api/office.ts:158-162` (AI fields are `:161-162`); remove `AiProgressBar` from `OfficeStats.tsx`; remove the AI chip from `NodePreviewDialog.tsx:218-224`.
4. **Repository / types** — remove `aiMonthlyLimitUsd` from `office.repository.ts` (select/return/create/update at `:24,49,178,200,230,254`) and `OfficeRow` in `lib/api/office.ts:65`.
5. **Worker** — delete `apps/worker/src/scheduler/ai-spend-refresh.ts`; remove its import + registration (`apps/worker/src/index.ts:57,102`); remove `SCHEDULER_AI_SPEND_REFRESH_ENABLED` from `apps/worker/src/env.ts:72`, `.env.example:154`, `docker-compose.portainer.yml:69`.
6. **Tests / fixtures** — fix AI-field assertions in `office.service.test.ts:289,339-340,353`, `OfficeForm.test.tsx:127,183,217`, `useTreeState.test.ts:44`; update the data-import excluded-field lists (`data-import-shared.ts:12`, worker validate/execute jobs) naming `aiMonthlyLimitUsd`.
7. **DB migration (new — never edit the old one)**: `DROP MATERIALIZED VIEW IF EXISTS ai_spend_monthly;` then `ALTER TABLE "office" DROP COLUMN "ai_monthly_limit_usd";` Remove the column from `schema.prisma:136`.
8. **Tidy** — orphaned i18n (`stats.aiBudget`, `settings.ai.{monthlySpend,approachingLimit,…}`) across all 7 locales; the `AGENTS.md` mentions; and the dangling comment in `apps/worker/src/jobs/log-insights.job.ts:12-15` referencing `checkAiBudget` (reword/remove once the service is gone).

**⚠️ CRITICAL — do NOT drop `ai_prompt_log.office_id`.** It's INDEPENDENT of the office budget and powers `apps/worker/src/scheduler/ai-spike-detect.ts` + `api/admin/import/ai-usage/route.ts`. Only the view + the office limit column go. Cost data is preserved (raw `ai_prompt_log` + spike detector survive); only the per-office aggregated UI disappears.

**Verify:** `pnpm --filter @ga10/web typecheck` + worker typecheck + `pnpm test`; AI routes still work (no 429); `ai-spike-detect` + import ai-usage still work; detail page + preview show no AI bar/chip; admin AI-settings still shows capability toggles; migration applies on a fresh `prisma migrate`.

---

## Phase 6 — Edit route → modal-only (D2: option b — literal route removal)

**Pre-flight (verified):** edit is triggered from **two hosts** — the tree client (menu `TreeNodeActions` + preview `NodePreviewDialog`, both funnel through `office-tree-client.tsx:217` `handleEdit`) and the standalone detail page (`[id]/page.tsx:212` `<Link>`). Both already soft-navigate, so the `@modal` interceptor already opens the modal in place. The `@modal/default.tsx` slot is shared by ALL interceptors — never delete it. No nav/breadcrumb/recent-items/e2e references the edit route (`trackRecentItem` records only the detail URL). `OfficeForm` self-renders its own submit row (no `formId` wiring) so it drops cleanly into any dialog body. The dirty-guard lives in `RouteModal.tsx:91-153`, not in `OfficeForm`.

> D2 context: Option (a) — keeping the interceptor and ensuring soft-nav — was the lower-risk path and is the house convention, but it does NOT literally remove the `/edit` URL (it survives as the no-JS/deep-link fallback). The requirement asks to remove the route, so we execute Option (b). Do NOT execute (a).

### 6.0 Reparent from Edit (IN SCOPE — moved up from Phase 8)
With edit becoming modal-only and able to change every field (name/code/type/address/…), NOT being able to change `Parent` is inconsistent. Today the parent dropdown only renders in `mode === 'create'` (`OfficeForm.tsx:399`), the edit `updateOffice` payload omits `parentId`, and `officeUpdateSchema` (`schemas/office.ts:36`) has no `parentId` — reparenting is only possible via tree drag-and-drop.
- **Client:** render the parent dropdown in edit mode too (`detailQuery` already seeds `parentId` from `row.officeDependencyId`; just stop gating the field on `mode === 'create'`). Exclude self + descendants from the options to pre-empt cycles.
- **Server — reuse the existing `moveOffice` endpoint** (verified the cleaner path): on save, if `parentId` changed, the form calls `moveOffice(id, parentId)` (→ `PUT …/[id]/move` → `moveOfficeService`, which ALREADY does parent-exists + `getAncestorIds` cycle check, `office.service.ts:199-221`) in addition to `updateOffice` for the other fields. Both client fns are already imported. Trade-off: two requests + non-atomic (acceptable; order = update then move, skip move when parent unchanged). The alternative — extending `updateOfficeService`/`officeUpdateSchema`/repo write with `parentId` + porting the cycle-check — is strictly more invasive (update never touches `officeDependencyId` today). Either way, **validate server-side** — never trust client-side option filtering.
- **Verify:** edit an office, change its parent to a valid target → saves + tree reflows; set parent to a descendant → `cycle_detected` surfaced (not a silent corrupt tree).

### 6.1 Controlled-modal conversion (execute)
1. Add `editId` state to `office-tree-client.tsx`; `handleEdit` sets it instead of `router.push`; host `<OfficeForm mode="edit" id={editId}>` in a controlled `AppDialog` and **re-implement the dirty-guard** (mirror `RouteModal.tsx:91-153`: gate `onHide` on `isDirty` → discard `ConfirmDialog`). On `onDone`: clear `editId` + `queryClient.invalidateQueries(['office-tree'])` (no `router.refresh` — there's no route nav now).
2. Add the **same** controlled dialog to `[id]/page.tsx` (the detail page has no tree client to host it) — its own `useState` + `AppDialog`; refresh via `invalidateQueries(['office', id])` on success (Phase 1.1 makes the page react-query-backed, so this just works). Easiest thing to miss.
3. Point `NodePreviewDialog.onEdit` at the new `editId` state; ensure the preview closes before the edit dialog opens (avoid stacked scrims).
4. **Delete** `admin/offices/[id]/edit/page.tsx` + `@modal/(.)admin/offices/[id]/edit/page.tsx` (and the now-empty `[id]/edit` + `@modal (.)…[id]` dirs). **Keep** the `new` create files + `@modal/default.tsx` + the `layout.tsx` `modal` slot.
5. Update both `AGENTS.md` files.

**Verify:** edit from tree menu, preview, and detail page all open the modal in place; dirty-guard warns on unsaved close; list/detail show fresh data after save; `/admin/offices/<id>/edit` 404s; `pnpm --filter @ga10/web typecheck`.

---

## Phase 7 — Drag-and-drop polish ("Drop here to move to top level")

Observation: replace/augment the dedicated root drop-zone banner with **direct in-tree DnD to top level**.

1. Keep the existing per-node DnD (`TreeNode.tsx`). Make the whole tree body a drop target so that dropping a node outside any row calls `moveOffice(id, null)` (move to top level) with an inline highlight — removing the need for the separate dashed banner.
2. Optionally show the banner only while dragging (`draggingId !== null`) rather than always — lower visual noise.
3. Ensure cycle/parent errors still surface (existing `resolveError`).

**Verify:** drag a child to top level via the tree directly (no banner) → moves to root; drag onto a node → reparents; cycle attempt → error toast.

---

## Phase 8 — Additional improvements found while reading the module

Own findings, not explicitly requested but worth it. Prioritizable/optional. (Reparenting from Edit was promoted to Phase 6.0 and is no longer listed here.)

1. **Dual i18n namespace** (`offices.*` for form/shells/breadcrumbs vs `dashboardPages.offices.*` for tree/detail/preview) — duplication (e.g. `status*`, `fields*`) and a source of missing-key confusion; `AGENTS.md` flags it as debt. Consolidate into one namespace in a single pass (touch all references + the DB catalog). Optional but reduces future translation bugs.
2. **Detail page loads the whole tree just for parent name + children** (`getOfficeTree()` + `findNodeAndParent`). Expensive on large trees. The dedicated `offices/[id]/relations` endpoint (built in Phase 3) can return parent + direct children, eliminating the full-tree fetch.
3. **History shows a truncated `userId`** (`userId.slice(0,8)…`) instead of the user's name. Resolve to name/email via a join or lookup. Audit-trail UX.
4. **Drag-and-drop has no keyboard / a11y support.** DnD is mouse-only; tree rows have no accessible reorder. At minimum add ARIA roles + a menu-based alternative (the parent dropdown from 6.0 partly covers "move"). Accessibility.
5. **`code` is upper-cased on `onChange`** but the regex allows lowercase and the server doesn't normalize — minor inconsistency; decide whether the code is case-sensitive and normalize in one place.
6. **No empty-state in Statistics** when all counts are 0 — add a soft empty-state (synergy with Phase 3).
7. **`OfficeStats` and `NodePreviewDialog` fetch the same stats** with the same `['office-stats', id]` key (react-query dedupes, OK) — when redesigning in Phase 3, keep a single source so they don't diverge.

**Verify (whichever are done):** `pnpm --filter @ga10/web typecheck`; reparenting from the edit modal works and respects the cycle-check; detail page no longer triggers a full `getOfficeTree`.

---

## Phase 9 — Tree expand/collapse by level ("quick depth control")

**Added 2026-06-15 (follow-up request).** Best-UX design for fast, level-based expand/collapse.

**Problem:** the hierarchy has a single central root (HQ) and every new office is created as a descendant of it. So the toolbar's two buttons are effectively all-or-nothing: **Collapse** hides everything except HQ, **Expand** opens the entire tree. There is no way to say "show me just the first 2 levels". Users want to **define the visible depth quickly**.

**Findings (verified against current code):**
- `useTreeState.ts` ALREADY exports the exact primitive needed: `initExpandedKeys(offices, depth = 2)` (`:28-50`) builds the `expandedKeys` map for all nodes whose depth `< depth`. The hook stores `expandedKeys` as a flat `id → true` map and exposes `toggleExpand` (`:148-158`), `forceExpand` (`:160-162`), `expandAll` (`:164-170`), `collapseAll` (`:172-174`).
- Toolbar `TreeSearch.tsx` renders the two all-or-nothing buttons on the right (`:66-81`) and takes `onExpandAll`/`onCollapseAll` props (`:13-14`).
- `office-tree-client.tsx` force-expands the WHOLE tree on first load (`didInitialExpand` + `expandAll`, `:96-101`) — large trees open fully every time.
- There is **no max-depth helper** yet; compute it from `offices` by walking `officeDependencyId` (mirror `getAncestorIds`, `useTreeState.ts:14-22`).
- A per-node "expand this whole branch" action does not exist; the chevron `onClick` in `TreeNode.tsx` only toggles the single node.

**Decision (UX/UI) — segmented level control + subtree power-action.** Two complementary affordances, both low-risk because the state primitive already exists:

1. **Primary: a compact "Niveles" segmented control** replacing the two bare buttons. One click jumps the whole tree to a known depth. This is the most discoverable, predictable answer to "definir rápido los niveles" and scales because the active segment shows the current depth.
2. **Power feature: Alt/Shift-click a node's chevron** to expand/collapse that node's ENTIRE subtree (not just one level) — for "open/close everything under HQ" without touching the rest.

> Alternatives considered & rejected: (a) a depth **slider** — less precise, poor for ≤4 levels, fiddly on touch; (b) a **dropdown** "Mostrar: Nivel N" — hides the current state behind a click and needs an extra interaction; (c) keeping only per-node subtree toggles — solves "under HQ" but NOT "define levels quickly". The segmented control surfaces the state and is one click; it wins on discoverability + speed.

### 9.1 Hook — level API (`useTreeState.ts`)
- Add `maxDepth: number` (memoized): deepest non-deleted node depth, computed via `officeDependencyId` walking.
- Add `expandToLevel(level: number)`: `setExpandedKeys(initExpandedKeys(offices, level))`. `level = 0` ⇒ collapse to roots only; `level >= maxDepth` ⇒ equivalent to `expandAll`. (Reuses the existing helper — no new traversal logic.)
- Add `appliedLevel: number | null` state: set by `expandToLevel`; **reset to `null` on any manual `toggleExpand`/`forceExpand`** so the active highlight never lies. (When `null`, no segment is highlighted — the tree is in a custom state.)
- Add `expandSubtree(id: string, expand: boolean)`: collect all descendant ids (DFS over `officeDependencyId`) and set/unset them in `expandedKeys` in one update. Powers 9.3.
- Keep `expandAll`/`collapseAll` (the segmented control maps its ends to them).

### 9.2 Toolbar — level control (`TreeSearch.tsx`)

> **Implemented variant (chosen 2026-06-15): a stepper**, not the numbered segmented control. Final shape `Niveles: [⊟ contraer todo] [− un nivel] N [+ un nivel] [⊞ expandir todo]`, where the centre shows the current uniform depth `N` (or `—` when the tree is in a custom/manually-toggled state), `−`/`+` step one level, the end caps collapse/expand all, and `−`/`+` disable at the bounds. Reason: the bare numbers "didn't say what they do"; the stepper makes expand/collapse explicit. The hook exposes `level` + `levelExact` (instead of `appliedLevel`). The segmented description below is the original sketch, kept for context.
- Replace the Collapse/Expand buttons with a segmented control: `[⊟] [1] [2] … [N] [⊞]` where the numbers go `1..maxDepth`. **Cap the rendered segments** when `maxDepth` is large (e.g. show `1 2 3 4` then a final `⊞ Todo`); never render an unbounded row — `log`/comment the cap.
  - `⊟` (pi-minus) ⇒ `collapseAll()` (level 0, roots only).
  - `N` ⇒ `expandToLevel(N)`.
  - `⊞` (pi-plus) ⇒ `expandAll()` (everything).
- Highlight the segment matching `appliedLevel`. Each segment has a tooltip ("Mostrar {count} niveles" / "Colapsar" / "Expandir todo").
- New props on `TreeSearch`: `maxDepth`, `appliedLevel`, `onLevel(level)`, plus the existing `onExpandAll`/`onCollapseAll`. Wire them from `office-tree-client.tsx`.
- **Keyboard** (mirror the existing `/`-focuses-search handler in `office-tree-client.tsx:122-133`): when focus is NOT in an input, digits `1`–`9` call `onLevel(n)`, `0` collapses, `` ` ``/`*` expands all. Document the shortcuts in a tooltip.

### 9.3 Per-node subtree toggle (`TreeNode.tsx`)
- In the chevron `onClick`, branch on `e.altKey || e.shiftKey`: call a new `onToggleSubtree(office.id)` (→ `expandSubtree`, expanding if currently collapsed, else collapsing the whole branch) instead of the single-node `onToggle`. Thread `onToggleSubtree` down like `onToggle`.
- Add an affordance: extend the chevron `aria-label`/`title` with "(Alt-clic: toda la rama)".

### 9.4 Sensible default open depth (`office-tree-client.tsx`)
- Change first-load from `expandAll()` (`:96-101`) to `expandToLevel(2)` so big trees don't open fully on every visit; the level control lets the user go deeper/shallower instantly. Keep the `didInitialExpand` ref guard. (If product prefers "open everything", keep `expandAll` — this is a 1-line toggle.)

### i18n (new keys — static fallback only, no DB publish needed)
- `dashboardPages.offices.tree.levelLabel` ("Niveles"), `level.collapseHint`, `level.expandAllHint`, `level.nHint` = `"Mostrar {count, plural, one {# nivel} other {# niveles}}"`, `level.altClickHint`. Add to all 7 locales (new keys resolve from the committed JSON; per the i18n rule, brand-new keys are served by the static fallback without a Translation-Manager publish).

### Verify
- Tree with HQ + ≥3 nested levels: `⊟` shows only HQ; `1` shows HQ + direct children; `2` shows two levels; `⊞` shows all; the active segment highlights and clears after a manual chevron toggle.
- Alt-click a mid-tree node collapses/expands its whole branch only.
- Keyboard `1/2/3/0` set levels when not typing in search.
- `pnpm --filter @ga10/web typecheck`; extend `useTreeState.test.ts` for `expandToLevel`, `maxDepth`, `expandSubtree`, and `appliedLevel` reset-on-manual-toggle.

---

## Appendix A — Exhaustive i18n gap (verified)

**32 keys total missing from the static fallback** (`en.json` + `es.json` + the other 5 locales). The rest of the module (`office-tree-client`, `TreeNode`, `TreeSearch`, `TreeNodeActions`, `NodePreviewDialog`, `QuickAddDialog`, `OfficeStats`, `badges`, `HoursEditor`, `IconPicker`, `trash-client`, `page.tsx`, `[id]/page.tsx`, `trash/page.tsx`) is **fully covered**.

### A) `OfficeForm.tsx` (namespace `offices.form`) — 30 keys
The `offices.form` block (`en.json:5356-5402`) is stale (still has `*Group` + bare `fields.*`). Add:
- **Top-level:** `parentNone`, `typeNone`, `parentSearch`
- **`tabs.`** `identity`, `location`, `contact`
- **`toasts.`** `created`, `saved`, `gpsFilled`, `aiError`, `gpsMissing`, `addressStandardized`, `addressEmpty`
- **`ai.`** `loading`, `fillGps`, `aiBadge`, `standardizing`, `standardize`, `standardizeHint`, `structuredAddress`
- **`fields.`** `codePlaceholder`, `namePlaceholder`, `iconHint`, `addressPlaceholder`, `addressStreet`, `addressPostalCode`, `addressCity`, `addressCountry`, `phonePlaceholder`, `notesPlaceholder`

### B) `office-map-client.tsx` — 2 keys (WRONG-NAMESPACE BUG, fix in Phase 2.1)
`tOffices('statusActive')` / `tOffices('statusInactive')` (L192-193) bind top-level `offices`, which lacks them. They exist under `dashboardPages.offices.statusActive/Inactive`. Fix = rebind the `useTranslations` or add the two keys to `offices`.

### Dead keys (in en.json, unused — optional cleanup, lower priority)
`offices.form.{identityGroup,locationGroup,contactGroup}`, `offices.form.fields.{parentIdPlaceholder,iconPlaceholder,hoursPlaceholder}`, `offices.form.errors.required`; `dashboardPages.offices.detail.{parentLabel,deleted}`, `dashboardPages.offices.tree.{loading,hint,actionsLabel}`, `dashboardPages.offices.hours.{open,close}`. **Do NOT remove** `offices.modal.{createTitle,editTitle}` — consumed by the `@modal` interceptor.

---

## Suggested PR slicing (with dependencies)

| PR | Phases | Depends on | Notes |
|---|---|---|---|
| **PR1** | 1 + 2 | — | Bugs + i18n. Low risk, high user-visible value. Phase 1.1 (react-query detail) is a prerequisite for PR5 step 6.1.2. |
| **PR2** | 3 | PR1 (i18n keys) | Related-tables feature. Adds the stats/relations counts + deep-links. |
| **PR3** | 4 | **PR2** | The preventive disable-block UI reuses PR2's counts (users/beneficiaries/children) for the "know before save" breakdown; also resolves the ⚠️ 4.2 prod-`details` blocker. Behavior change + tests. |
| **PR4** | 5 | — (independent) | AI-budget full removal (D1). Destructive migration — can land any time; independent of PR1–3. Keep `ai_prompt_log.office_id`. |
| **PR5** | 6 + 7 | **PR1** | Modal-only edit (D2 option b) + DnD. 6.1.2 relies on PR1's react-query detail page for post-save refresh. |
| **PR6** | 8 | PR2/PR3 (relations endpoint) | Optional polish. Prioritize 8.1 (i18n consolidation) + 8.2 (drop full-tree fetch). Rest as time allows. |
