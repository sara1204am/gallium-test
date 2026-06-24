# QA Audit Report — Gallium (`@ga10/web`) — Module: inbox

- **Scope:** Per-module — **inbox** (internal staff-to-staff messaging: `/inbox` → `/api/inbox` + `/api/inbox/[id]`, table `internal_message`) — higher-depth, 3 lenses over both endpoints + every method.
- **Branch / commit:** `feat/skill-qa` @ `858b8958`
- **App under test:** live dev server on http://localhost:3650; docker stack healthy; DB seed — 8 `internal_message` rows.
- **Method:** repo-wide deterministic gate (carried) → inbox deep pass via 3 lens agents (CRUD+validation · auth/anon/IDOR-tenancy · UX-UI) driving the real HTTP API as admin/editor/viewer/auditor + an anonymous jar, with DB read-back → adversarial verify.
- **Severity bands:** every finding shows the level↔band pair — **P0 · High**, **P1 · Medium**, **P2 · Low**.
- **Run cost:** 5 agents, ~291k agent tokens, ~15 min (small module; no P0/P1 to verify-heavy).

> **Line-number caveat:** line numbers below are as-of commit `858b8958` and may have drifted across later commits. The **function/symbol name is the primary anchor**; the line number is a hint — locate by symbol, not by line.

## Verdict: ⛔ BLOCKED — 1× P0 (repo-wide gate only); the module itself is clean

The **module is the cleanest audited so far**: **0 P0, 0 P1** — every security/IDOR/validation prior **REFUTED**. Only **design/UX P2** gaps remain. The sole ship-blocker is the **repo-wide typecheck P0 · High** carried from the gate; on its own merits inbox is **READY**. Adversarial verify **corrected the one P1 candidate down to P2** (compose-UUID/no-reply is a usability gap, not a defect).

| Layer | P0 · High | P1 · Medium | P2 · Low |
| --- | --- | --- | --- |
| DB | 0 | 0 | 1 |
| Functional | 0 | 0 | 4 |
| UX | 0 | 0 | 4 |
| UI | 0 | 0 | 1 |
| **Module total** | **0** | **0** | **10** |

**Totals — High: 0 · Medium: 0 · Low: 10** (module). Including the repo-wide gate: **High: 1 · Medium: 3 · Low: 11**.

> **Healthy (verified — the whole security model holds):** **anonymous → 401** on every method of both endpoints; **CSRF-missing → 403** on POST/PATCH/DELETE. **List strictly scoped to the session user** — the four roles see fully **disjoint** sets (recipient for inbox/archived, sender for sent). **No IDOR** — there is no `GET /api/inbox/[id]` read surface at all (405), and PATCH/DELETE go through `ownedRecipientMessage` (`id + toUserId=me`), so a non-recipient mark-read/delete → **404**. **No sender spoofing** — `fromUserId` is derived from the session and the send schema is `.strict()` (a body `fromUserId`/`senderId` → 400 "Unrecognized key"). **Validation is airtight** — empty/oversized subject(1..200)/body(>20000), missing-required, unknown-field, wrong-type, invalid `?box`, invalid JSON all → **400** (ZodError mapped, **no 500s anywhere**); non-existent recipient → 404 `recipient_not_found`; nothing garbage persisted. **i18n** — the `inbox.*` namespace is fully ES-translated and the page renders **no avatar `<img>`** (sender shown as text), so the `[TODO]` and CSP-avatar priors are **N/A here**. Read/unread round-trip (`PATCH {read:true/false}` sets/clears `readAt`) is correct.

---

## Gate (Stage A) — repo-wide, carried from the same-commit runs

| Check | Result | Sev |
| --- | --- | --- |
| `pnpm typecheck` | **98 errors** — duplicate `ioredis`/bullmq `TS2345`; build blocked (shared: SHARED-001 — see [shared-issues](../shared-issues.md#shared-001)) | **P0 · High** |
| `pnpm lint` | 8 errors / 1342 warnings / 256 infos | P1 · Medium / P2 · Low |
| `pnpm test` | 4 failed (`session-channel` BroadcastChannel/jsdom), 2425 passed | P1 · Medium |
| root `db:*` scripts | broken on pnpm 9.15 (missing `exec`) | P1 · Medium |
| `db-checks.mjs` | `prisma validate` ✓; 36 destructive-DDL warns; drift unverified | P2 · Low |
| doctor:json / knip | Windows ESM crash / not installed | Not run |

---

## 1. DB

### [INB-P2-001] [P2 · Low] DB · Single shared `softDelete` flag — a recipient deleting a message also destroys the sender's Sent copy
- **What:** `internal_message` has **one** boolean `softDelete` (not per-party). `deleteMessageService` allows only the **recipient** (`ownedRecipientMessage` requires `toUserId=me`) and sets `softDelete=true`; the `sent` list filters `{fromUserId:me, softDelete:false}`, so the message **vanishes from the sender's Sent box**. Verified live: admin→editor "QA-SHARED-DEL-TEST" present in admin Sent=true; editor `DELETE` → `{ok}`; admin Sent now **false**. The sender can never delete their own sent message **and** silently loses it when the recipient deletes.
- **Fix:** per-party delete flags (`deletedBySender` / `deletedByRecipient`) and only hard-delete when both are set.
- **Where:** `apps/web/src/server/services/inbox.service.ts`
- **Acceptance test:** `recipient DELETE of a message keeps it in the sender's Sent box — GET /api/inbox?box=sent still returns the row for fromUserId after the recipient deletes`

## 2. Functional

- **[INB-P2-002]** [P2 · Low] No `GET /api/inbox/[id]` handler (405) — the `[id]` route exports only PATCH+DELETE; a client can only obtain a message via the list (capped at 200 rows, no per-id fetch). The CRUD "read-back by id" round-trip isn't possible through the API. — `apps/web/src/app/api/inbox/[id]/route.ts` **Acceptance test:** `GET /api/inbox/<id> returns 200 with the message for its recipient (not 405)`
- **[INB-P2-003]** [P2 · Low] No office/tenancy boundary on the recipient — `sendMessageService` resolves the recipient with `findFirst({where:{id}})` only (no office/staff-only/softDelete filter), and the route has no `roles` option, so **any** authenticated role (incl. `viewer`) can message **anyone org-wide**, even **beneficiary/portal accounts** (undeliverable rows that still persist). Live: viewer(HQ)→Lena(NORTH) → 201; admin→`seed-ur-beneficiary` → 201. Design gap (no leak), but unbounded internal messaging + junk rows. — `apps/web/src/server/services/inbox.service.ts:36` **Acceptance test:** `POST /api/inbox to a beneficiary/portal or cross-office recipient → 400/403, no internal_message row persisted`
- **[INB-P2-004]** [P2 · Low] List has no pagination and no read/unread filter — `GET /api/inbox` takes only `?box`; `listInboxService` uses `take:200` with no cursor/limit/offset and no `?unread` param (unread computed client-side). Exceeds the project's "never return >100 records without paging" rule; scalability/contract gap. — `apps/web/src/server/services/inbox.service.ts` **Acceptance test:** `GET /api/inbox returns a paginated envelope (cursor/limit ≤100) and honors ?unread=true`
- **[INB-P2-005]** [P2 · Low] Self-send allowed — no `toUserId !== me` guard; admin→admin POST → 201, appears in both inbox and sent (self-noise). Arguably should be 400. — `apps/web/src/server/services/inbox.service.ts` **Acceptance test:** `POST /api/inbox with toUserId === session user → 400`

## 3. UX

- **[INB-P2-006]** [P2 · Low] Compose requires a raw user UUID and there's no Reply affordance — the compose "To" field is a free-text input bound to `compose.toUserId` (placeholder "Id del usuario destinatario"), with **no recipient search/picker** and **no `/api/admin/users` lookup** from the page; received messages expose only mark-read/archive/favorite, **no Reply**. So a normal user can't obtain a recipient id in-app. Sending itself works (201). **Corrected P1→P2 by both verifiers** (usability gap on a secondary tool; sender id is in the API payload, admins can look ids up; not a functional/security defect). — `apps/web/src/app/(dashboard)/inbox/inbox-client.tsx` **Acceptance test:** `compose "To" field offers a recipient picker (no raw UUID) and a received message exposes a Reply action`
- **[INB-P2-007]** [P2 · Low] Sender cannot manage their own sent message — `update`/`delete` both require `toUserId=me`, so PATCH/DELETE on a message you **sent** always 404; the UI hides all actions when `box==='sent'`. Sent messages are permanent/unmanageable from the sender side (no delete/unsend/archive). — `apps/web/src/server/services/inbox.service.ts` **Acceptance test:** `sender PATCH/DELETE on a message they sent succeeds (archive/delete own sent), not 404`
- **[INB-P2-008]** [P2 · Low] No loading state — `rows` initialises to `[]` and the GET runs in a `useEffect`, so both SSR and first client render show `t('empty')`="Sin mensajes." A user with messages briefly sees "no messages" before data arrives; box switches flash the same. No spinner/skeleton distinguishes loading from empty. — `apps/web/src/app/(dashboard)/inbox/inbox-client.tsx` **Acceptance test:** `inbox page shows a loading skeleton/spinner before rows resolve, not the empty-state copy`
- **[INB-P2-009]** [P2 · Low] Error state surfaces raw technical text — `call()` throws `Error('HTTP ' + status)` and the page renders that verbatim in red, so a failed load/send shows the user "**HTTP 401**" / "**HTTP 500**" — untranslated, not actionable, no retry (contrast the rest of the app's friendly i18n error copy). — `apps/web/src/app/(dashboard)/inbox/inbox-client.tsx` **Acceptance test:** `a failed inbox load/send renders translated, actionable error copy — never the literal "HTTP 401"/"HTTP 500"`

## 4. UI

- **[INB-P2-010]** [P2 · Low] Global Cmd+K command-palette `[TODO]` strings ship into the `/inbox` payload — the page's serialized next-intl bundle contains ~80 `[TODO] Search…` / `[TODO] …` strings, but they are **not** in the rendered `/inbox` DOM (0 matches in placeholder/aria/visible text) — they belong to the global search/command-palette and only surface on **Cmd+K**. **Cross-cutting, not inbox-owned**; the fix belongs to the search/nav i18n. (Inbox's own `inbox.*` keys are fully ES.) — `apps/web/messages/es.json` (shared: SHARED-007) See [shared-issues](../shared-issues.md#shared-007). **Acceptance test:** `the /inbox next-intl payload contains zero "[TODO]" strings`

---

## Bugs the individual tests MISSED — the headline value

The inbox module has **no app-level specs at all** (the only "inbox" test files are inside `node_modules`), so the module was **entirely untested** — yet the deep pass found **no security/correctness defects**, only the design/UX P2s above. Notable that an untested, security-sensitive (private-messaging) module turned out **clean** on auth/IDOR/spoof/validation. The P2s (shared softDelete, no office boundary, no pagination, raw error text) are exactly the kind of design/contract gaps that have no test and no symptom at seed scale.

## What was NOT tested before — now exercised

- The **full CRUD round-trip** (send → list → mark read/unread → delete) with DB read-back, valid + invalid payloads.
- **Cross-user IDOR** (read/mark/delete another user's private message), **sender spoofing** (body `fromUserId`), **cross-office / beneficiary recipient**, and **self-send** — none previously exercised.
- **Anonymous + CSRF** on both endpoints, and the **list-scoping disjointness** across four roles.

## Cross-cutting themes

- **A genuinely clean module** — derives identity from the session, scopes the list to the caller, uses `.strict()` schemas and `ownedRecipientMessage` ownership checks, maps `ZodError`→400. It's a good template for the patterns other modules got wrong (sender-from-session vs the form-engine/portal `instanceof` 500s; ownership-before-mutate vs the dms `parse` ACL bypass).
- **The `[TODO]` Cmd+K leakage** is the same global app-shell i18n gap seen on every module's pages (consent/dms/beneficiaries/offices) — it travels with the shell, not the module.
- **No pagination on a list endpoint** echoes the project's own server-layer rule; worth a sweep of all `take:200`-style list services.

## Modules covered / NOT covered

- **Deep-audited:** inbox — both `/api/inbox` endpoints across every method (CRUD/validation, auth/anon/IDOR/tenancy/sender-spoof, and the rendered ES page).
- **Not in scope this run:** every other module (per-module audit). The repo-wide gate P0 still applies.

## Not run / skipped

- `pnpm doctor:json` (Windows ESM crash), `pnpm knip:check` (not installed), DB drift — carried from the gate.
- The `unreadCountService` exists in the service but is **wired to no route** (the top-bar bell uses the separate notifications system) — noted, not a defect.

## Recommended fix order

1. **Per-party soft-delete** (DB) — stop a recipient's delete from destroying the sender's Sent copy; give the sender delete/archive on their own sent messages.
2. **Recipient boundary + picker** — staff-only (+ office-aware) recipient resolution, a recipient search/picker, and a Reply affordance (turns the feature from "type a UUID" into usable messaging).
3. **List pagination + `?unread` filter** (server-layer rule), a **loading state**, and **translated/actionable error copy** (replace raw "HTTP nnn").
4. **Self-send guard** + a `GET /api/inbox/[id]` handler if per-message deep-links are wanted.
5. Repo-wide gate (ioredis dedupe → typecheck P0). (The global Cmd+K `[TODO]` fix lives with the search/nav i18n, not inbox.)
