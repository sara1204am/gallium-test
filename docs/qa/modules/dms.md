# QA Audit Report — Gallium (`@ga10/web`) — Module: dms

- **Scope:** Per-module — **dms** (document management: `/dms` → `/api/dms/**`, 11 endpoints — list/create, bulk, summary, [id] get/update/delete, confirm, download, parse, restore, versions + version confirm/download) — higher-depth, 4 lenses over all endpoints.
- **Branch / commit:** `feat/skill-qa` @ `858b8958`
- **App under test:** live dev server on http://localhost:3650; docker stack healthy; DB seed — 10 documents (+10 versions), all in the single HQ office; tables `dms`/`dms_version`/`dms_chunk`/`dms_log`/`dms_def`.
- **Method:** repo-wide deterministic gate (carried from the same-commit runs) → dms deep pass via 4 lens agents (CRUD+upload/confirm-validation · parse/versions/bulk/summary · auth/anon/IDOR-tenancy · UX-UI) driving the real HTTP API + presigned-MinIO PUT/GET as admin/editor/viewer/auditor + an anonymous jar, with DB + Redis(BullMQ) read-back → 8 adversarial verifiers.
- **Severity bands:** every finding shows the level↔band pair — **P0 · High**, **P1 · Medium**, **P2 · Low**.
- **Run cost:** 18 agents, ~1.14M agent tokens, ~42 min for the deep pass.

> **Line-number caveat:** line numbers below are as-of commit `858b8958` and may have drifted across later commits. The **function/symbol name is the primary anchor**; the line number is a hint — locate by symbol, not by line.

## Verdict: ⛔ BLOCKED — 1× P0 (repo-wide gate)

The module's **metadata/auth baseline is solid**, but the **file-handling surface has 4 confirmed P1 (Medium)** — a real **authorization bypass on `parse`**, a **hollow upload validation gate** (no magic-byte, no real AV), a **dev upload break** (CSP), and **broad i18n leakage**. The ship-blocker is the repo-wide typecheck **P0 · High** carried from the gate. Adversarial verify **confirmed all 4 P1** (parse-no-authz verified down to the enqueued BullMQ jobs in Redis).

| Layer | P0 · High | P1 · Medium | P2 · Low |
| --- | --- | --- | --- |
| DB | 0 | 0 | 1 |
| Functional | 0 | 2 | 4 |
| UX | 0 | 1 | 1 |
| UI | 0 | 1 | 1 |
| **Module total** | **0** | **4** | **7** |

**Totals — High: 0 · Medium: 4 · Low: 7** (module). Including the repo-wide gate: **High: 1 · Medium: 7 · Low: 8**.

> **Healthy (verified, no finding):** init/metadata validation is solid (mime + extension whitelist, 100MB cap, strict unknown-field, negative/zero/float size → 400; **`ZodError` → 400 not 500**); **anonymous → 401** on all 11 endpoints; **CSRF-missing → 403**; **restore is admin-gated** (viewer/editor → 403); **download/detail/update/delete/versions all `resolveOfficeScope` and presign the MinIO object AFTER the authz lookup** — no presign-before-authz leak, no cross-office read via those paths; **audit writes record `user_id`** (dms 10/10 — unlike offices); version add/confirm/download round-trip + ordering correct; **cross-doc version download IDOR blocked** (404); bulk enforces write ACL + its affected-count matches reality.

---

## Gate (Stage A) — repo-wide, carried from the same-commit runs

| Check | Result | Sev |
| --- | --- | --- |
| `pnpm typecheck` | **98 errors** — duplicate `ioredis`/bullmq `TS2345`; build blocked | **P0 · High** |
| `pnpm lint` | 8 errors / 1342 warnings / 256 infos | P1 · Medium / P2 · Low |
| `pnpm test` | 4 failed (`session-channel` BroadcastChannel/jsdom), 2425 passed | P1 · Medium |
| root `db:*` scripts | broken on pnpm 9.15 (missing `exec`) | P1 · Medium |
| `db-checks.mjs` | `prisma validate` ✓; 36 destructive-DDL warns; drift unverified | P2 · Low |
| doctor:json / knip | Windows ESM crash / not installed | Not run |

> The typecheck **P0 · High** (duplicate `ioredis`/bullmq `TS2345`) is shared: SHARED-001. See [shared-issues](../shared-issues.md#shared-001).

---

## 1. DB

### [DMS-P2-001] [P2 · Low] DB · `GET /api/dms/summary` counts diverge from the list (PENDING inflation + no office scope)
- **What:** `GET /api/dms/summary` (admin) → `total:10`, but `GET /api/dms` → `total:8`. The diff = 2 never-confirmed `PENDING` uploads the listing hides (`scanStatus:{not:'PENDING'}`) but `summarize()` counts. `summarize()` also injects **no `officeId`** filter (the list does), so a scoped user gets **cross-office** totals.
- **Root cause:** `summarize()` filters only `{softDelete:false}` — no `scanStatus` exclusion, no office scope — while `listAll`/`countDms` apply both.
- **Impact:** the dashboard/header reports a count the user can't reconcile with the list, and (latent, single seed office) leaks cross-office aggregate counts.
- **Fix:** apply the same `scanStatus` + `officeIds` filters in `summarize()` that the list uses.
- **Where:** `apps/web/src/server/repositories/dms.repository.ts:180-198`
- **Acceptance test:** `expect((await GET('/api/dms/summary')).total).toBe((await GET('/api/dms')).total)` for a given office scope — summary must apply the same `scanStatus:{not:'PENDING'}` + `officeIds` filter as the list.

## 2. Functional

### P1 · Medium

### [DMS-P1-001] [P1 · Medium] Functional/Security · `POST /api/dms/[id]/parse` has NO authorization — ACL bypass + missing office-scope IDOR
- **What:** The parse route is the **only `[id]` handler** that calls **neither `requireRead/requireWrite` nor `resolveOfficeScope`** — it does `ctx.prisma.dms.findUnique({where:{id,softDelete:false}})` directly. Live: `auditor@ga10.com` (zero dms permissions — **403** on GET detail/download/versions) and `viewer` (read-only — 403 on PATCH/DELETE) **both** got **200 `{jobId, parseStatus:'QUEUED'}`** on a real PDF — a **write by a denied role**. Redis read-back: `bull:parse-doc:<jobId>` rows with `userId: seed-ur-auditor` / `seed-ur-viewer` sitting in `parse-doc:wait`. A non-existent id → 404 (not 403), proving **existence alone** gates the route — no ACL.
- **Repro:**
```bash
# login as auditor (zero dms perms), capture cookie jar + csrf
curl.exe -c jar.txt -b jar.txt -X POST http://localhost:3650/api/auth/login `
  -H "content-type: application/json" -d '{"email":"auditor@ga10.com","password":"<seed-password>"}'
$CSRF = (curl.exe -s -b jar.txt http://localhost:3650/api/auth/csrf | ConvertFrom-Json).token
curl.exe -b jar.txt -X POST http://localhost:3650/api/dms/<docId>/parse -H "x-csrf-token: $CSRF"
# expect: 403 dms_write_denied → actual: 200 {"jobId":N,"parseStatus":"QUEUED"}
# confirm the job actually enqueued under the denied user:
docker exec ga10-redis redis-cli LRANGE bull:parse-doc:wait 0 -1
# expect: empty → actual: job payload with "userId":"seed-ur-auditor"
```
- **Root cause:** `withAuth()` with no `roles` option + raw Prisma access; every sibling op routes through `dms.service.ts` which gates with `requireRead/requireWrite + resolveOfficeScope('dms:*')`.
- **Impact:** broken access control — any authenticated user (any role, any office) can mutate `parseStatus` and enqueue OCR/parse worker jobs on **any** document by id → **cross-tenant tamper + worker/AI resource abuse + queue-flood DoS** (also non-idempotent + unaudited, below). Not P0: the parse output lands in `parsed.json` (behind the ACL'd GET), so no direct byte exfiltration to the attacker.
- **Fix:** add `requireWrite` + `resolveOfficeScope(ctx,'dms:*')` (mirror `getDetail`), ideally by moving the logic into a `dms.service` function instead of touching Prisma in the route.
- **Verification:** CONFIRMED by all verifiers (code + HTTP + Redis-job read-back).
- **Where:** `apps/web/src/app/api/dms/[id]/parse/route.ts:15-38`
- **Acceptance test:** `expect((await POST('/api/dms/'+id+'/parse', { as: 'viewer' })).status).toBe(403)` and same for `auditor` — a role lacking `dms:write` must not enqueue a parse job (assert nothing added to `bull:parse-doc:wait`).

### [DMS-P1-002] [P1 · Medium] Functional/Security · Upload `confirm` does no magic-byte check and no real AV scan — disguised/oversized content stored & served as a trusted type (shared: SHARED-006)
- **What:** `POST /api/dms/[id]/confirm` (and the version confirm) only does `storage.exists()` then `scanStatus = /eicar/i.test(fileName) ? 'INFECTED' : 'CLEAN'` — a **regex on the client-supplied filename**, not the bytes. mime/size are the client-declared init values, never re-derived. Live: `POST /api/dms {fileName:'disguised.pdf', fileMime:'application/pdf', fileSize:40}` → presigned PUT of 47 plain-text bytes (`…<script>alert(1)</script>`) → confirm → **`{scanStatus:'CLEAN'}`**; `GET …/download` serves the literal text as `application/pdf`. Declared `fileSize=40` vs real **47** → no size reconciliation, so the 100MB cap (checked only against the client number at init) is **bypassable by under-declaring**.
- **Repro:**
```bash
# as admin: init upload with a pdf mime + under-declared size
$CSRF = (curl.exe -s -b jar.txt http://localhost:3650/api/auth/csrf | ConvertFrom-Json).token
$init = curl.exe -s -b jar.txt -X POST http://localhost:3650/api/dms -H "x-csrf-token: $CSRF" `
  -H "content-type: application/json" `
  -d '{"fileName":"disguised.pdf","fileMime":"application/pdf","fileSize":40,"officeId":"<hqOffice>"}' | ConvertFrom-Json
# PUT 47 plain-text bytes (mismatched magic bytes) to the presigned URL
"harmless text <script>alert(1)</script>" | Out-File -Encoding ascii bad.bin
curl.exe -X PUT $init.uploadUrl --data-binary "@bad.bin"
curl.exe -b jar.txt -X POST "http://localhost:3650/api/dms/$($init.id)/confirm" -H "x-csrf-token: $CSRF"
# expect: rejected on magic-byte mismatch / size reconcile → actual: {"scanStatus":"CLEAN"}
curl.exe -b jar.txt "http://localhost:3650/api/dms/$($init.id)/download" -I
# expect: not served as application/pdf → actual: content-type application/pdf over text bytes
```
- **Impact:** content-type confusion (arbitrary bytes served under a trusted declared mime), **real AV bypass** (only files literally named `eicar` are flagged; actual malware passes CLEAN), and size-cap bypass. `X-Content-Type-Options: nosniff` prevents direct in-browser XSS, so it's a **defense-in-depth/compliance gap** (malware storage/distribution) rather than a live exploit — but it violates `.claude/rules/security.md` ("validate mime type AND magic bytes (file-type)… run a virus scan") and `storage.md`.
- **Fix:** re-derive mime via `file-type` magic bytes on the stored object, reconcile the actual size against the cap, and run the real AV (ClamAV) job before marking CLEAN.
- **Verification:** CONFIRMED (one verifier weighed P2 for the nosniff mitigation; the majority + the size-cap/AV-bypass facets hold it at P1).
- **Where:** `apps/web/src/server/services/dms.service.ts:283-328` (`confirmUpload`) + `:523-581` (`confirmVersionUpload`)
- **Acceptance test:** `expect(confirmUpload(idOf('disguised.pdf' with text bytes))).rejects` on magic-byte mismatch and the stored `scanStatus` is never `'CLEAN'` until a real AV pass; also `expect` confirm to reject when the actual object size exceeds the declared/cap value.
- See [shared-issues](../shared-issues.md#shared-006).

### P2 · Low (Functional)

- **[DMS-P2-002]** [P2 · Low] **Parse job is not idempotent** — 3 consecutive `POST …/parse` on the same (already-QUEUED) doc returned `jobId 1,2,3`, each re-enqueuing a BullMQ job with no `already QUEUED/PROCESSING` guard / 409 → queue-flood (compounds the parse-authz finding). — `apps/web/src/app/api/dms/[id]/parse/route.ts:27-37`
  - **Acceptance test:** `expect((await POST('/api/dms/'+id+'/parse')).status).toBe(409)` when the doc is already `QUEUED`/`PROCESSING` (only the first enqueues a job).
- **[DMS-P2-003]** [P2 · Low] **Parse runs before the AV scan** — the route never checks `scanStatus`; `POST …/parse` on a `PENDING` (unscanned, disguised) doc → 200 QUEUED, so the worker parses a file that hasn't passed AV (download/version-download both block PENDING/INFECTED — parse doesn't). — `apps/web/src/app/api/dms/[id]/parse/route.ts:18-26`
- **[DMS-P2-004]** [P2 · Low] **Version history omits the base version (v1); original orphaned** — initial upload creates the `dms` row but **no `dms_version` row**; after adding v2, `GET …/versions` lists only v2, v1 is not downloadable, and its MinIO object is orphaned (`promoteVersion` repoints `dms.filePath` to v2). Version history starts at v2; the original revision is unrecoverable. — `apps/web/src/server/services/dms.service.ts:467-515`
  - **Acceptance test:** `expect((await GET('/api/dms/'+id+'/versions')).map(v=>v.version)).toContain(1)` — the base upload must materialize a downloadable `dms_version` row before any v2 is added.
- **[DMS-P2-005]** [P2 · Low] **`editor` role can't list the documents it can mutate** — the seed gives `editor` only `['dms:*','write']`; `requireRead` needs `read`, so `editor GET /api/dms` → **403 `dms_read_denied`** (admin/viewer/super → 200). Fail-closed (not a security hole) but a role-matrix inconsistency. — `apps/web/prisma/seed.ts`

## 3. UX

### [DMS-P1-003] [P1 · Medium] UX · Document upload is dead in dev — CSP `connect-src` blocks the XHR PUT to MinIO (shared: SHARED-005)
- **What:** The presigned PUT target is `http://localhost:9200` (`MINIO_ENDPOINT`), but the dev CSP `connect-src` is `'self' ws: wss: https:` (**no `http:`**), so `DmsUploadDialog`'s `xhr.open('PUT', init.uploadUrl)` is blocked. Live `securitypolicyviolation`: `{directive:'connect-src', blockedURI:'http://localhost:9200/…?…x-id=PutObject'}` → `TypeError: Failed to fetch`. The user sees progress reach ~15% then **"Error durante la subida. Inténtalo de nuevo."** with no path to success. (A server-side curl PUT to the same URL → 200, proving only the browser CSP blocks it.)
- **Repro:**
```bash
# Browser repro (dev), real CSP block:
# 1. Login at http://localhost:3650 and open /dms
# 2. Click "Upload document", choose any file → progress reaches ~15% then
#    "Error durante la subida. Inténtalo de nuevo."
# 3. DevTools console shows a securitypolicyviolation:
#    directive=connect-src blockedURI=http://localhost:9200/...?...x-id=PutObject
# Control (server-side PUT to the SAME presigned URL succeeds):
curl.exe -X PUT "<uploadUrl from POST /api/dms>" --data-binary "@file.pdf"
# expect: browser XHR PUT succeeds → actual: CSP blocks it (TypeError: Failed to fetch); curl PUT → 200
```
- **Impact:** **every presigned browser upload fails in dev** — the core "add a document" flow is unusable locally. Dev-only (a prod **https** MinIO endpoint is covered by the `https:` source).
- **Fix:** add the dev MinIO origin to `connect-src` (or serve MinIO over https in dev / proxy uploads through a same-origin endpoint).
- **Verification:** CONFIRMED by both verifiers (real-browser `securitypolicyviolation` + server-side PUT 200 control).
- **Where:** `apps/web/src/middleware.ts` (`buildCsp` `connect-src`) + `apps/web/src/components/dms/DmsUploadDialog.tsx`
- **Acceptance test:** `expect(buildCsp({ dev: true })).toMatch(new RegExp('connect-src[^;]*' + minioOrigin))` — the dev `connect-src` must include the `MINIO_ENDPOINT` origin so the presigned XHR PUT is allowed.
- See [shared-issues](../shared-issues.md#shared-005).

### [DMS-P2-006] [P2 · Low] UX · Inline PDF/image preview blocked + viewer fails silently (no `onError`) (shared: SHARED-005)
- `buildCsp` has **no `frame-src`**, so the MinIO-origin PDF `<iframe>` falls back to `default-src 'self'` and is blocked **even over https in prod** (origin ≠ self); `img-src` lacks `http`, so image previews break in dev. `DmsPreviewDialog` renders `<iframe>/<img>` with **no `onError`**, so the viewer pane just shows blank (only the sidebar download works). — `apps/web/src/middleware.ts` (missing `frame-src`) + `apps/web/src/components/dms/DmsPreviewDialog.tsx`
  - See [shared-issues](../shared-issues.md#shared-005).

## 4. UI

### [DMS-P1-004] [P1 · Medium] UI/i18n · `[TODO]` leakage across `/dms` — 29 keys render literal English to ES users (shared: SHARED-007)
- **What:** The `dashboardPages.dms` subtree has **29 `[TODO]`-prefixed keys** rendered verbatim in ES. Confirmed live (Playwright innerText + the **DB-merged catalog** `GET /api/i18n/catalog?lang=es`, which proves the DB publish does **not** override them): every grid scan chip shows `[TODO] Clean` (×8), card preview `[TODO] Preview is not available for this file type.` (×8), the upload modal (`[TODO] Upload document / Drop a file here… / Up to 100 MB / Attach to / Nothing / Upload`), and the preview dialog (`[TODO] File/Size/Type/Category/Attached to/Uploaded/TAGS/Download to view`).
- **Repro:**
```bash
# Browser repro (ES is the default locale):
# 1. Open http://localhost:3650/dms in the ES locale
# 2. Observe grid scan chips render "[TODO] Clean" and card preview
#    "[TODO] Preview is not available for this file type."
# Catalog confirm (DB publish does NOT override the source [TODO]s):
curl.exe -s "http://localhost:3650/api/i18n/catalog?lang=es" | ConvertFrom-Json | `
  Select-Object -ExpandProperty dashboardPages | Select-Object -ExpandProperty dms
# expect: Spanish strings, no "[TODO]" prefix → actual: 29 keys prefixed "[TODO] ..."
```
- **Impact:** broad user-visible English leakage across the **whole module** for ES users (the default locale). Cosmetic (no functional/security impact) but module-wide.
- **Fix:** translate the `dashboardPages.dms.*` keys in `es.json` (+ peers) and re-publish the DB catalog.
- **Verification:** CONFIRMED by both verifiers (static + live merged catalog + rendered DOM).
- **Where:** `apps/web/messages/es.json` (`dashboardPages.dms.*` — 29 keys, lines ~1275-1340)
- **Acceptance test:** `expect(document.querySelector('main').innerText).not.toMatch(/\[TODO\]/)` on the rendered `/dms` page in the ES locale (list, upload modal, preview dialog).
- See [shared-issues](../shared-issues.md#shared-007).

### [DMS-P2-007] [P2 · Low] UI · App-shell `[TODO]` strings visible on `/dms` in ES (shared: SHARED-007)
- The global topbar/AI-launcher chrome renders `[TODO] Search…`, `[TODO] Help & support`, `[TODO] Hide/Open AI assistant`, `[TODO] Ask the assistant ⌘J` on every `/dms` visit (app-shell namespace, outside dms; recurs on every module's pages). — `apps/web/messages/es.json` (app-shell namespace)
  - See [shared-issues](../shared-issues.md#shared-007).

---

## Bugs the individual tests MISSED — the headline value

`dms.spec.ts`, `dms.service.test.ts`, `dms-attachment.service.test.ts` exist, yet every finding is `missedByTests`:

- **parse-no-authz (P1)** — `e2e/dms.spec.ts` has no `parse` reference and the service tests never drive `parse` as a **non-admin**; the ACL bypass only shows when a `viewer`/`auditor` hits the route.
- **Upload no-magic-byte/AV (P1)** — the service tests have no `confirm`/scan/mime cases; nothing uploads a **disguised** file and reads it back.
- **Upload dead-in-dev (P1)** — `dms.spec.ts` asserts the **English** button label and runs where the PUT succeeds, so it structurally can't catch the ES `[TODO]` leak or the live `connect-src` block.
- **i18n `[TODO]` (P1)** — no test asserts ES strings on the rendered `/dms` DOM.
- **summary-divergence / version-v1-omitted / parse-non-idempotent (P2)** — only surface under adversarial inputs (count reconciliation, second version, repeated parse) the happy-path specs never send.

## What was NOT tested before — now exercised

- The full **upload→confirm→download** round-trip with **disguised/oversized** payloads (magic-byte/AV/size-cap gate).
- **`parse`/`versions`/`bulk`/`summary`/`restore`** HTTP routes end-to-end (specs cover the service, not these routes), incl. **per-role + cross-scope** access and **BullMQ job** read-back in Redis.
- **IDOR** on `download` / `versions/[versionId]/download` (presign-before-authz check) and on `parse` (the bypass).
- **Rendered ES-locale** `/dms` (list, upload modal, preview dialog) for i18n/CSP/dead-ends.

## Cross-cutting themes

- **A single route that bypasses the service-layer ACL** — `parse` touches Prisma directly and skips `requireWrite`/`resolveOfficeScope`, exactly like the offices `markCompleted`/`mintToken` pattern. Routing **every** mutation through the service (never raw Prisma in a route) would close both.
- **File-upload trust** — `dms confirm` (no magic-byte/AV) is the same class as the **user avatar** finding; both need `file-type` magic bytes + a real ClamAV job. A shared upload-validation helper would fix them together.
- **CSP × cross-origin MinIO** recurs everywhere — avatar (`img-src`), dms upload (`connect-src`), dms preview (`frame-src`/`img-src`). The structural fix is a **same-origin storage proxy** (or https MinIO + the right CSP sources) plus `onError` fallbacks.
- **`[TODO]` i18n in the default ES locale** recurs (consent gate, beneficiaries, now 29 dms keys) — and the **DB published catalog mirrors the gaps**, so the source keys must be translated.

## Modules covered / NOT covered

- **Deep-audited:** dms — all 11 `/api/dms` endpoints across CRUD/upload-validation, parse/versions/bulk/summary/restore, auth/anon/IDOR-tenancy, and the rendered ES pages (list, upload, preview, versions).
- **Not in scope this run:** every other module (per-module audit). The repo-wide gate P0 still applies.

## Not run / skipped

- `pnpm doctor:json` (Windows ESM crash), `pnpm knip:check` (not installed), DB drift (shadow-DB friction) — carried from the gate.
- Cross-office IDOR on `parse`/`summary` is **real in code** (no `officeId` filter) but couldn't be demoed live because all seed docs/users share the single HQ office — the missing-scope code path is the same one the scoped routes apply.

## Recommended fix order

1. **`parse` authorization** (P1) — add `requireWrite` + `resolveOfficeScope` (and an idempotency guard + scanStatus check while there); close the cross-tenant write/DoS.
2. **Upload validation** (P1) — magic-byte (`file-type`) + size reconciliation + real ClamAV scan in `confirmUpload`/`confirmVersionUpload` (shared with the avatar fix).
3. **CSP for MinIO** — add the dev origin to `connect-src`/`img-src` + a `frame-src`, and `onError` fallbacks (fixes upload-dead + preview-blank).
4. **i18n** — translate the 29 `dashboardPages.dms.*` keys (+ app-shell `[TODO]`) and re-publish.
5. **Data/contract P2s** — summary scope+PENDING, base-version (v1) row, editor read grant.
6. Repo-wide gate (ioredis dedupe → typecheck P0).
