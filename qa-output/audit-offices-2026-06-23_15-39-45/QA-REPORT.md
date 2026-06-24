# QA Audit Report — Gallium (`@ga10/web`) — Module: offices

- **Scope:** Per-module — **offices** (`/admin/offices` → `/api/admin/offices/**`, 8 endpoints: list/create, trash, [id] get/update/delete, history, move, relations, restore, stats) — higher-depth, 4 lenses over all endpoints.
- **Branch / commit:** `feat/skill-qa` @ `858b8958`
- **App under test:** live dev server on http://localhost:3650; docker stack healthy; DB seed tree — 16 offices, 1 root (HQ) → NORTH (13 beneficiaries) / SOUTH (12) + children.
- **Method:** repo-wide deterministic gate (carried from the same-commit runs) → offices deep pass via 4 lens agents (CRUD+validation · tree/move/restore/stats/history · auth/anon/role-scope/IDOR · UX-UI) driving the real HTTP API as admin/editor/viewer/auditor + an anonymous jar, with DB read-back → 8 adversarial verifiers.
- **Severity bands:** every finding shows the level↔band pair — **P0 · Alta**, **P1 · Media**, **P2 · Baja**.
- **Run cost:** 10 agents, ~819k agent tokens, ~35 min for the deep pass.

## Verdict: ⛔ BLOCKED — 1× P0 (repo-wide gate)

The **module is structurally solid** (cycle prevention rock-solid, validation strict, read-IDOR gated) but has **2 confirmed P1 (Media)** — a real **broken-access-control privilege escalation** and a **lost audit actor**. The ship-blocker is the repo-wide typecheck **P0 · Alta** carried from the gate. Adversarial verify **confirmed both P1** and **corrected the restore-orphan candidate P1→P2**.

| Layer | P0 · Alta | P1 · Media | P2 · Baja |
| --- | --- | --- | --- |
| DB | 0 | 0 | 1 |
| Functional | 0 | 2 | 4 |
| UX | 0 | 0 | 2 |
| UI | 0 | 0 | 3 |
| **Module total** | **0** | **2** | **10** |

**Totals — Alta: 0 · Media: 2 · Baja: 10** (module). Including the repo-wide gate: **Alta: 1 · Media: 5 · Baja: 11**.

> **Healthy (verified, no finding):** **cycle prevention is rock-solid** — move-under-own-descendant, self-parent (`newParentId==id`), deep cross-level cycle, non-existent parent, trashed parent all return **4xx (`cycle_detected` / `parent_not_found`), never 500, never persist a cycle** (verified by tree + DB read-back each time); the **`uuid()`-vs-`VarChar(50)` bug is CONFIRMED FIXED** here (`officeIdSchema = z.string().min(1).max(50)` accepts seed ids, rejects 60-char garbage with 400); **no catalogs-style self-parent hole** (`officeUpdateSchema` is `.strict()` with no `officeDependencyId` field — re-parent only via `/move`); **ZodError → 400** on every invalid body; **anonymous → 401** on all 8 endpoints; **CSRF-missing/mismatch → 403**; **stats/relations counts match the DB**; **read-side IDOR gated** (non-member subtree → 403). The offices module's own strings are fully ES-translated (the `[TODO]` leakage below is global app-shell chrome).

---

## Gate (Stage A) — repo-wide, carried from the same-commit runs

| Check | Result | Sev |
| --- | --- | --- |
| `pnpm typecheck` | **98 errors** — duplicate `ioredis`/bullmq `TS2345`; build blocked | **P0 · Alta** |
| `pnpm lint` | 8 errors / 1342 warnings / 256 infos | P1 · Media / P2 · Baja |
| `pnpm test` | 4 failed (`session-channel` BroadcastChannel/jsdom), 2425 passed | P1 · Media |
| root `db:*` scripts | broken on pnpm 9.15 (missing `exec`) | P1 · Media |
| `db-checks.mjs` | `prisma validate` ✓; 36 destructive-DDL warns; drift unverified | P2 · Baja |
| doctor:json / knip | Windows ESM crash / not installed | Not run |

---

## 1. DB

### [P2 · Baja] DB · Restoring a child whose parent is still trashed orphans it (dangling parent pointer, phantom root)
- **What:** Trash a child then its parent (both soft-deleted), then `POST …/offices/<child>/restore` → 200 with `officeDependencyId` still pointing at the **trashed** parent. `GET …?tree=true` then lists the child as a **root-level** node, while `GET …/offices/<parent>` → 404. Verified by DB read-back (`child.soft_delete=f, office_dependency_id=<parent>`; `parent.soft_delete=t`).
- **Root cause:** `restoreOfficeService` only flips `softDelete=false, status=true` — no parent-liveness check or re-parent-to-live-ancestor; `buildTree` silently promotes any node whose parent isn't in the live map to a root.
- **Severity (corrected P1→P2 by verify):** the parent row still physically exists (soft-deleted), so the FK constraint holds — it's a logical/display inconsistency, admin-only, **self-heals when the parent is restored**, no data loss, and office scoping uses explicit `officeIds` (not the rendered tree) so no authz impact. Triggered by an uncommon out-of-order admin sequence.
- **Fix:** on restore, reject (or re-parent to a live ancestor / root) when the parent is still trashed; signal the user.
- **Where:** `apps/web/src/server/services/office.service.ts:275`

## 2. Functional

### P1 · Media

### [P1 · Media] Functional/Security · Broken access control — read-only roles (viewer/auditor) and editor can UPDATE/MOVE/DELETE their own office
- **What:** A read-only `viewer` mutated an office. Live: `PUT /api/admin/offices/<HQ> {"phone":"+1 000 VIEWER HACK"}` as `viewer@ga10.com` → **200**, and an admin read-back confirmed the value **persisted to the DB** (then reverted). Same gate passes for `editor` and `auditor` (`PUT {}` → 200), for **MOVE** (`viewer PUT …/move {parentId:null}` → 200), and for **DELETE** (`viewer DELETE HQ` → 409 `office_has_dependents` — i.e. **authz PASSED**, blocked only by dependents; a viewer on a dependent-free leaf could delete it).
- **Root cause:** `requireOfficeWrite(ctx, officeId)` grants write when `ctx.user.officeIds.includes(officeId)` — a mere **`user_office` membership** — independent of role, after the Casbin `office:*` checks fail. The seed gives `office:*` write only to `admin`/`super_admin`; `editor`/`viewer`/`auditor` have **no office policy at all**, yet every seeded staff has a `user_office` row on HQ.
- **Impact:** privilege escalation (OWASP A01) on an **admin-managed** domain — explicitly read-only roles can mutate office records. Bounded to the user's own member office(s), and DELETE is gated by dependents, so verifiers held it at **P1** (not P0). Negative control correct: `viewer PUT` on a **non-member** office (NORTH) → 403 `office_write_denied`.
- **Fix:** `requireOfficeWrite` must require an actual `office:*`/`office:<id>` **write policy** (Casbin), not membership; membership may scope *which* offices an authorized writer can touch, but must not *grant* write.
- **Verification:** CONFIRMED by both verifiers (live viewer mutation persisted + reverted).
- **Where:** `apps/web/src/server/services/office.service.ts:84-94` (`requireOfficeWrite`)

### [P1 · Media] Functional · Office audit log never records the acting user — History can never attribute a change
- **What:** Every `entity_audit_log` row for `model='office'` has **`user_id = NULL`**, even for writes done by an authenticated admin. DB: `SELECT count(*), count(user_id) … WHERE model='office'` → 24 / 0. The `/history` route resolves `userId → display name`, so the History timeline always shows null/System.
- **Root cause:** `withAuth` calls `buildContext` → `auditContext.enterWith({userId:null})` **before** auth, then re-sets `enterWith({userId: claims.sub})` **after** `await requireAuth` — the deferred re-entry doesn't propagate into the Prisma audit-extension hook (`prisma-audit.ts:143` reads `auditContext.getStore()?.userId` → null).
- **Impact:** accountability — the whole point of the office History timeline — is lost for **every** office write. (Verifiers noted the same `enterWith`-after-`await` defect also nulls attribution on the **BullMQ-queued** models — catalog, form_response, beneficiary_note, beneficiary_form_assignment, consent_acceptance are all 0/total — so the root cause is **broader than offices**; some sync models — dms, address_book, system_setting — do attribute.) Not P0 (the what/when is still recorded; no security/data-loss).
- **Fix:** ensure the post-auth `enterWith({userId})` runs in the same async context that reaches the Prisma audit hook (e.g. wrap the handler body in `auditContext.run({userId}, …)` after auth instead of a deferred `enterWith`).
- **Verification:** CONFIRMED by both verifiers (created/renamed/deleted an office as admin → all audit rows `user_id` null).
- **Where:** `apps/web/src/server/http/with-auth.ts:114` (+ `context.ts:45`, `prisma-audit.ts:143`)

### P2 · Baja (Functional)

- **[P2 · Baja] MOVE does not authorize the destination parent** — `moveOfficeService` checks `requireOfficeWrite(ctx, id)` for the moved office but performs **no authorization on `newParentId`** (only existence + cycle). A scoped office-write user can re-parent an office they own under **any** office, incl. one outside their scope. Bounded (must own the moved node). Fix: authorize the destination parent too. — `apps/web/src/server/services/office.service.ts:228-237`
- **[P2 · Baja] Office read-scope does NOT expand to descendants** — an `editor` with `officeIds=[HQ]` (root) gets `GET …?tree=true` → only HQ with no children, and `GET …/offices/NORTH/stats` → **403 `office_read_denied`** though NORTH is a direct child of HQ. The read gates use `ctx.user.officeIds.includes(id)` instead of the descendant-expanded scope (`getOfficeIdsWithDescendants`) the rest of the app uses. (The inverse of the write bug above: read too strict, write too loose.) Fix: use the descendant-expanded scope for reads. — `apps/web/src/server/services/office.service.ts:137`
- **[P2 · Baja] `GET …/[id]/history?limit=<non-numeric>` → 500** — `Math.min(Number(limit ?? 50), 100)` with no Zod: `limit=abc` → `NaN` → `findMany({take: NaN+1})` throws → generic 500. (`limit=-5`/`99999` → 200.) The sibling `relations` route Zod-validates `limit` (→ 400). A malformed query should be 400, not 500. — `apps/web/src/app/api/admin/offices/[id]/history/route.ts:16`
- **[P2 · Baja] `NotFoundError` puts a human sentence (echoing the id) into `error.code`** — `get`/`update`/`move` throw `new NotFoundError(\`Office ${id} not found\`)`, so the JSON is `{"error":{"code":"Office ghost-id-123 not found"}}` instead of a stable code (`not_found`). Inconsistent with `create` (`parent_not_found`), breaks client i18n/code-matching, and reflects the supplied id back. — `apps/web/src/server/services/office.service.ts:144/193/235`

## 3. UX

- **[P2 · Baja] UX · Disabled AI-assistant FAB overlaps the bottom tree row and blocks its Actions (⋯) menu** — the fixed bottom-right `.ai-fab` (currently disabled, `[TODO] Open AI assistant`) overlays the bottom-most office row; a click on the last row's Actions button is intercepted by the FAB (`<button disabled class="ai-fab"> … intercepts pointer events`). Hiding `.ai-assistant-root` restores the click. — `.ai-assistant-root` / offices tree layout
- **[P2 · Baja] UX · Trash page "Eliminada" (deleted-date) column shows `createdAt`, not the deletion timestamp** — `trash-client.tsx` computes the label from `row.createdAt`; `OfficeRow` exposes no `deletedAt`, so the **creation** date is shown under a "Deleted" header (coincides only for same-day rows). — `apps/web/src/app/(dashboard)/admin/offices/trash/trash-client.tsx:95`

## 4. UI

- **[P2 · Baja] UI/i18n · Office TYPE labels are hardcoded English on the ES UI** — `OFFICE_TYPE_LABELS` is a hardcoded English map (`HQ:'Headquarters'`, `HOSPITAL:'Hospital'`, `PHARMACY:'Pharmacy'`, …) consumed by `TypeBadge` and the detail TIPO field **without `useTranslations()`**. Rendered live: tree type pills, detail TIPO, map list, and the create/edit type dropdowns all show English. (Same hardcoded-English class as the beneficiaries list headers/form.) Violates "All user-visible strings go through `useTranslations()`". — `apps/web/src/components/offices/office-types.ts` + `badges.tsx:25`
- **[P2 · Baja] UI/i18n · Office count not pluralized in ES ("1 oficinas")** — `{count} {t('officesCount')}` uses the static plural word; no ICU plural, so `count=1` renders "1 oficinas" instead of "1 oficina". — `apps/web/src/app/(dashboard)/admin/offices/components/TreeSearch.tsx:73`
- **[P2 · Baja] UI · Visible `[TODO]` app-shell chrome on every offices page** — the topbar renders `[TODO] Search…` (+ `[TODO] Help & support`, `[TODO] Open AI assistant`). Global app-shell, not the offices namespace (offices' own strings are clean) — but visible on all four offices pages. — global app-shell i18n

---

## Bugs the individual tests MISSED — the headline value

Offices has decent specs (`office.service.test.ts`, `office-scope.test.ts`, `e2e/offices.spec.ts`), yet every finding is `missedByTests`:

- **Broken access control (P1)** — the specs test admin happy paths and the cycle guard; none drive a **read-only role** through a write and assert it's rejected (membership-grants-write is invisible until you `PUT` as `viewer`).
- **Audit actor null (P1)** — no test asserts that `entity_audit_log.user_id` is **populated** after an authenticated write; the History route is tested for shape, not attribution.
- **Restore-orphan + history-500 + NotFound-code (P2)** — the untested **out-of-order restore**, **non-numeric `limit`**, and **error-code contract** only surface under adversarial inputs the happy-path specs never send.
- **Read-scope-no-descendants (P2)** — no test logs in as a **root-office** non-admin and checks they can see their children.

## What was NOT tested before — now exercised

- The **move/restore/relations/stats/history** HTTP routes end-to-end (the specs cover the service + tree-state hook, not these routes).
- **Cycle attacks** on `/move` (self / descendant / deep / non-existent / trashed parent) + self-parent via `PUT` — all confirmed blocked.
- **Per-role write/read matrix** (admin/editor/viewer/auditor) + anonymous + CSRF across all 8 endpoints, with DB read-back.
- **Out-of-order trash/restore** lifecycle and **stats/relations vs DB** reconciliation.

## Cross-cutting themes

- **Authorization is inverted in this module:** the **write** gate is too permissive (membership grants write — P1) while the **read** gate is too restrictive (no descendant expansion — P2). Both should route through the same `getOfficeIdsWithDescendants` scope **plus** a real Casbin write policy.
- **Audit-actor loss is broader than offices** — the `enterWith`-after-`await` defect nulls `user_id` on all queued-model audits too (catalog, form_response, beneficiary_note, …). A single fix in `with-auth.ts`/`context.ts` restores attribution platform-wide.
- **Hardcoded-English in static maps** (office type labels) is the same i18n class as the beneficiaries list/form — strings that never reach `useTranslations()` and can't be fixed by translating the message catalog.
- **Positive:** the `uuid()`-vs-`VarChar(50)` schema-drift bug (a P1 elsewhere) is **fixed here**, and cycle prevention is exemplary — a good template for catalogs (which still has the self-parent hole).

## Modules covered / NOT covered

- **Deep-audited:** offices — all 8 `/api/admin/offices` endpoints across CRUD/validation, tree/move/restore/stats/history/relations, auth/anon/role-scope/IDOR, and the rendered ES pages (tree, map, new, trash, detail).
- **Not in scope this run:** every other module (per-module audit). The repo-wide gate P0 still applies.

## Not run / skipped

- `pnpm doctor:json` (Windows ESM crash), `pnpm knip:check` (not installed), DB drift (shadow-DB friction) — carried from the gate.

## Recommended fix order

1. **`requireOfficeWrite` Casbin policy** (P1) — require an actual office write permission, not `user_office` membership; close the viewer/auditor/editor write escalation.
2. **Audit actor attribution** (P1) — fix the `enterWith`-after-`await` so `user_id` is recorded (restores office History **and** the queued-model audits platform-wide).
3. **Read-scope descendant expansion** + **MOVE destination authorization** — align both with `getOfficeIdsWithDescendants`.
4. **Robustness/contract P2s** — history `limit` Zod (400 not 500), `NotFoundError` stable code, restore parent-liveness check.
5. **i18n/UX P2s** — office type labels via `useTranslations()`, ES plural, trash "Eliminada" field, AI-FAB overlap, app-shell `[TODO]`.
6. Repo-wide gate (ioredis dedupe → typecheck P0).
