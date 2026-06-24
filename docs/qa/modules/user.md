# QA Audit Report — Gallium (`@ga10/web`) — Module: user

- **Scope:** Per-module — **user** (the `/api/user/*` self-service surface: profile, profile/photo, preference, bug-reports + [id], consent/accept, welcome/complete) — higher-depth, 4 lenses over all endpoints.
- **Branch / commit:** `feat/skill-qa` @ `110a26f4`
- **App under test:** live dev server on http://localhost:3650; docker stack healthy; DB seeded (17 staff users).
- **Method:** repo-wide deterministic gate (carried from the same-commit runs) → user-module deep pass via 4 lens agents (CRUD+validation · bug-reports+photo · auth/anon/IDOR-tenancy · UX-UI) driving the real HTTP API as editor/viewer/admin + an anonymous jar, with DB read-back → 8 adversarial verifiers.
- **Severity bands:** every finding shows the level↔band pair — **P0 · High**, **P1 · Medium**, **P2 · Low**.
- **Run cost:** 12 agents, ~763k agent tokens, ~35 min for the deep pass.

> **Line-number caveat:** line numbers below are as-of commit `110a26f4` and may have drifted across later commits. The **function/symbol name is the primary anchor**; the line number is a hint — locate by symbol, not by line.

## Verdict: ⛔ BLOCKED — 1× P0 (repo-wide gate)

The **module itself is healthy** on security & functional grounds: **0 P0**, **1 P1 (Medium)**, 9 P2 (Low). The deep pass **refuted all three project-wide priors for this module** and confirmed strong tenancy. The ship-blocker is the **repo-wide typecheck P0** carried from the gate. Adversarial verify **corrected 3 candidates P1→P2** (avatar AV gap; CSP avatar block; photo-upload dead-end) and **confirmed the one P1** (untranslated consent gate).

| Layer | P0 · High | P1 · Medium | P2 · Low |
| --- | --- | --- | --- |
| DB | 0 | 0 | 0 |
| Functional | 0 | 0 | 4 |
| UX | 0 | 1 | 3 |
| UI | 0 | 0 | 2 |
| **Module total** | **0** | **1** | **9** |

**Totals — High: 0 · Medium: 1 · Low: 9** (module). Including the repo-wide gate: **High: 1 · Medium: 3 · Low: 9**.

> **Healthy (verified, no finding):** all 3 priors **REFUTED** for this module — no `ZodError`-as-500 (profile/preference use **local** Zod schemas so `instanceof` fires → every invalid payload is **400** with field errors, zero 500s); schemas are **`.strict()`** so injected `userId`/`email`/`id` in the body are rejected 400 and **cannot override the session identity** (identity comes only from `claims.sub`); **IDOR solid** — cross-user `GET /api/user/bug-reports/<foreignId>` → **403 `not_owner`** (no leak), list scoped to the caller, even admin gets 403 on the user route; **anonymous → 401** on all 9 endpoint/method combos; **CSRF-missing → 403** on every mutation; `consent/accept` is idempotent (no duplicate row); `bug-reports` `limit` validated 1–50. Surface note (not a defect): `preference` is **POST-only** (`GET/PUT` → 405) and there is **no** `POST /api/user/bug-reports` (creation lives at `/api/bug-reports/submit`).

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

The `pnpm typecheck` P0 is the **`ioredis`/bullmq** duplicate-types issue (shared: SHARED-001). See [shared-issues](../shared-issues.md#shared-001).

---

## 1. DB

No findings — the `user` module's writes (profile, preference, consent, welcome, photo key) persist and read back correctly; no integrity issues observed.

## 2. Functional

### [USR-P2-001] [P2 · Low] Functional · `POST /api/user/profile/photo` returns 500 (not 4xx) on a non-multipart body
- **What:** `POST …/profile/photo` (authed, valid CSRF) with `Content-Type: application/json` body `{}` or an empty body → **500 `{"error":{"code":"internal"}}`**. With a proper multipart body it behaves correctly (missing/wrong `file` → 400 `file_required`, text-as-image → 400 `invalid_mime`).

**Repro:**
```bash
# authenticated jar + CSRF token already captured in $JAR / $CSRF
curl.exe -s -o NUL -w "%{http_code}\n" -b $JAR ^
  -H "x-csrf-token: $CSRF" -H "Content-Type: application/json" ^
  -X POST http://localhost:3650/api/user/profile/photo -d "{}"
# expect: 415 (non-multipart) or 400 (parse failure) → actual: 500 {"error":{"code":"internal"}}
```

- **Root cause:** the handler calls `await req.formData()` with no try/catch; a non-multipart body makes `formData()` throw, which falls through `withAuth`'s catch-all → generic 500. The sibling `/api/bug-reports/submit` route guards this (415 `unsupported_media_type` / 400 `invalid_multipart`); the photo route doesn't. Auth + CSRF are enforced first, so no security impact — only wrong error mapping.
- **Fix:** wrap `req.formData()` and map non-multipart → 415, parse failure → 400 (mirror `bug-reports/submit`).
- **Where:** `apps/web/src/app/api/user/profile/photo/route.ts:10`
- **Acceptance test:** `assert POST /api/user/profile/photo with Content-Type: application/json body {} returns 415 (or 400 invalid_multipart), never 500`

### [USR-P2-002] [P2 · Low] Functional/Security · Avatar upload trusts client MIME only — no magic-byte check, no AV scan (shared: SHARED-006)
- **What:** `updateProfilePhoto()` validates only `file.type` (the client-supplied multipart `Content-Type`) and `file.size`, then `storage.put()` directly. Live PoC: a plaintext file containing `<script>alert(1)</script>` sent as `type=image/png` was **accepted (200)**, stored in MinIO, and served back verbatim.

**Repro:**
```bash
# authenticated jar + CSRF token captured in $JAR / $CSRF
echo "<script>alert(1)</script>" > evil.png
curl.exe -s -b $JAR -H "x-csrf-token: $CSRF" ^
  -F "file=@evil.png;type=image/png" ^
  -X POST http://localhost:3650/api/user/profile/photo
# expect: 400 invalid_mime (magic-byte gate) + AV scan queued → actual: 200, bytes stored & served verbatim
```

- **Severity (corrected P1→P2 by verify):** stored & served as `Content-Type: image/png` **with `X-Content-Type-Options: nosniff`**, so the browser won't execute it — **no working stored XSS**; the endpoint is authenticated self-service writing only to the caller's own avatar key (no IDOR). The genuine residual is a **defense-in-depth/compliance gap**: arbitrary/unscanned bytes persist with no magic-byte gate and no AV scan, contradicting `.claude/rules/security.md` ("validate mime type AND magic bytes" + "Run virus scan as a background job").
- **Fix:** add `file-type` magic-byte validation and queue the ClamAV scan (as security.md mandates) before/after `storage.put()`.
- **Verification:** CONFIRMED by both verifiers (reproduced; both lowered to P2 for lack of a working exploit).
- **Where:** `apps/web/src/server/services/user-profile.service.ts` (`updateProfilePhoto`)
- **Acceptance test:** `assert uploading a text file with type=image/png is rejected 400 invalid_mime (magic-byte) and not persisted to storage`
- See [shared-issues](../shared-issues.md#shared-006).

### [USR-P2-003] [P2 · Low] Functional · `welcome/complete` re-stamps `firstLoginCompletedAt` on every call
- **What:** `completeWelcome()` sets `firstLoginCompletedAt: new Date()` unconditionally. DB read-back: `2026-03-30 …` → `2026-06-23 …` after a second `POST`. The flag stays "completed" but the **original onboarding timestamp is overwritten** each call (corrupts first-login analytics/audit).
- **Fix:** only stamp when `firstLoginCompletedAt` is null (value-idempotent).
- **Where:** `apps/web/src/server/services/user-profile.service.ts` (`completeWelcome`)
- **Acceptance test:** `assert calling POST /api/user/welcome/complete twice leaves firstLoginCompletedAt unchanged at the original timestamp`

### [USR-P2-004] [P2 · Low] Functional · `bug-reports/[id]` leaks existence via 403-vs-404 + presigns foreign media before the ownership check
- **What:** the route calls `getBugReportDetailService(ctx, id)` first (loads the row + history and **presigns** the screenshot/recording keys), then checks ownership → `403 not_owner`. A non-existent id → `404`. So an authed user can **enumerate** which report ids exist (403 = exists-but-foreign vs 404 = absent), and foreign media is presigned before authorization (no data returned, but wasted work / oracle).
- **Fix:** check ownership **before** materializing/presigning; return **404 for both** non-existent and non-owned.
- **Where:** `apps/web/src/app/api/user/bug-reports/[id]/route.ts`
- **Acceptance test:** `assert GET /api/user/bug-reports/<existing-foreign-id> and /<absent-id> both return 404 (no 403-vs-404 oracle, no presign before the ownership check)`

## 3. UX

### [USR-P1-001] [P1 · Medium] UX/Compliance · The staff consent gate `/consent` is fully untranslated in ES — every gate string is a raw `[TODO]` (shared: SHARED-007)
- **What:** With ES as `DEFAULT_LOCALE`, the blocking staff consent gate renders raw placeholders: `[TODO] Before you continue`, `[TODO] Required to continue`, `[TODO] I accept the terms`, `[TODO] Decline & sign out`, `[TODO] Your acceptance is logged with date & IP…`, etc. The **entire `consent.*` namespace (~230 keys)** is `[TODO]` in `es.json`, with UTF-8 mojibake (`â€¦`, `â€œ`).

**Repro:**
```bash
# 1. Flip the gate ON for a seeded user by removing their consent acceptance row:
docker exec ga10-postgres psql -U ga10 -d ga10 -c "DELETE FROM consent_acceptance WHERE \"userId\" = '<seededUserId>';"
# 2. Log in as that user with locale ES and open the gate:
#    browser → http://localhost:3650/consent   (ES = DEFAULT_LOCALE)
# expect: localized strings ("Antes de continuar", "Acepto los términos", "Rechazar y cerrar sesión")
# actual: raw "[TODO] Before you continue", "[TODO] I accept the terms", "[TODO] Decline & sign out" (200 OK)
```

- **Root cause / verification:** verifiers proved it renders **live** — they removed a user's consent_acceptance row (flipping `staffConsentPending` true), logged in as that user in ES, and `/consent` returned **200** displaying all the `[TODO]` strings. Critically, the **DB published translation catalog also returns `[TODO]`** for these keys (it deep-merges over the static fallback and would win — it doesn't), so this is a genuine live untranslated state, not a build artifact. (The original probe's "gate not renderable" caveat was wrong — seed users had simply pre-accepted.)
- **Impact:** every staff user accepting consent **in the default language** sees raw placeholders on a **compliance** screen.
- **Fix:** translate the `consent.*` namespace (gate keys first) in `es.json` (+ peers) and re-publish the DB catalog; fix the mojibake (re-encode UTF-8).
- **Verification:** CONFIRMED by both verifiers (live render + DB-catalog check).
- **Where:** `apps/web/src/app/(dashboard)/consent/consent-client.tsx` + `apps/web/messages/es.json` (`consent.gate.*`)
- **Acceptance test:** `assert /consent rendered in ES (DEFAULT_LOCALE) contains no '[TODO]' substring and consent.gate.* resolves to localized strings`
- See [shared-issues](../shared-issues.md#shared-007).

### [USR-P2-005] [P2 · Low] UX · `consent.*` admin namespace fully `[TODO]` + mojibake (shared: SHARED-007)
- The adjacent admin consent-management UI (`/admin/consent`) shares the same untranslated `consent.*` block (~230 keys `[TODO]`, mojibake `â€¦`/`â€œ`/`Â·`). Profile (`~es.json:4434`) and welcome (`~6875`) namespaces were checked and are **clean**. — `apps/web/messages/es.json` (`consent.*`)
- See [shared-issues](../shared-issues.md#shared-007).

### [USR-P2-006] [P2 · Low] UX · Visible topbar `[TODO]` on every self-service page in ES (shared: SHARED-007)
- Live DOM on `/settings/profile` + `/settings/bug-reports` shows `[TODO] Search…` and `[TODO] Ask the assistant ⌘J` in the topbar (global chrome, not the module). Rendered live → the DB catalog also lacks the ES values. — `es.json` `search.*` / `aiAssistant.launcher.*`
- See [shared-issues](../shared-issues.md#shared-007).

### [USR-P2-007] [P2 · Low] UX · Welcome wizard office-selector shows raw office IDs instead of names
- The onboarding office step renders `<option value={id}>{id}</option>`, so multi-office staff see opaque ids (`seed-office-hq-000…`) instead of office names (and the step summary omits the chosen office). Only surfaces for users with `officeIds.length > 1`. — `apps/web/src/app/(dashboard)/welcome/welcome-wizard.tsx:~184-196`

## 4. UI

### [USR-P2-008] [P2 · Low] UI · CSP `img-src` blocks the MinIO avatar; `UserAvatar` has no `onError`→initials fallback (shared: SHARED-005)
- **What:** Avatars are presigned from `http://localhost:9200` (MinIO), but the enforced page CSP is `img-src 'self' data: blob: https:` — `http://localhost:9200` is neither `self` (:3650) nor `https:`, so Chrome blocks every avatar `<img>` (live: `naturalWidth=0`). `UserAvatar` renders `<img src={profileImage}>` with **no `onError` handler**, so it never falls back to the initials `<div>` — the avatar is permanently blank for any user **who has uploaded a photo**.
- **Severity (corrected P1→P2 by verify):** dev-environment-specific (a prod **https** MinIO matches the `https:` token and would load); seed users default to `profileImage=null` and render initials fine — the block only manifests after an upload. The **env-independent real defect is the missing `onError`→initials fallback** (any failed load — expired presign, network, blocked scheme — yields a broken empty avatar).
- **Fix:** add an `onError` fallback to initials in `UserAvatar`; serve avatars via a same-origin proxy (or https MinIO) rather than embedding a cross-origin presigned URL in `<img src>`.
- **Where:** `apps/web/src/components/UserAvatar/index.tsx`
- See [shared-issues](../shared-issues.md#shared-005).

### [USR-P2-009] [P2 · Low] UI · Profile-photo upload is a silent dead-end: 200 + success toast, but the photo never displays (shared: SHARED-005)
- **What:** `POST /api/user/profile/photo` with a valid PNG → **200** + `{profileImage: http://localhost:9200/…}`; `ProfilePhotoCard` fires `toast.success('photo.updated')` and re-renders `UserAvatar` with that same `http://localhost:9200` URL — which is CSP-blocked exactly like the seed avatar. Net: the user uploads, sees "updated", and the avatar stays blank. The backend works (file stored, DB updated — verified via read-back).
- **Severity (corrected P1→P2 by verify):** display-only, dev-MinIO-http artifact (https endpoint would render); same root anti-pattern as the CSP avatar block (cross-origin presigned URL in `<img src>` instead of a same-origin proxy).
- **Fix:** same as above (same-origin proxy / https) — then the success toast matches reality.
- **Where:** `apps/web/src/app/(dashboard)/settings/profile/_components/ProfilePhotoCard.tsx`
- See [shared-issues](../shared-issues.md#shared-005).

---

## Bugs the individual tests MISSED — the headline value

Only `user-profile.service.test.ts` exists (service-level); every finding here is `missedByTests`:

- **Consent gate untranslated in ES (P1)** — no test renders the gate in the default locale or checks the **published DB catalog** for `[TODO]` leaves; it only shows when an active staff agreement forces the gate.
- **Avatar no magic-byte/AV (P2)** — no test uploads a **disguised non-image**; the service test checks the happy path.
- **Photo route 500-on-non-multipart (P2)** — no test sends a **non-multipart** body to the photo route.
- **403-vs-404 oracle (P2)** — no test compares the **error code for an existing-foreign vs absent** id.
- **welcome re-stamp (P2)** — no test calls `welcome/complete` **twice** and checks the timestamp.

## What was NOT tested before — now exercised

- **Every `/api/user/*` endpoint** under valid+invalid payloads, anonymous (empty jar), CSRF-missing, and **cross-user IDOR** (viewer vs editor vs admin), with DB read-back.
- **Identity-from-body** injection (foreign `userId`/`email`/`id` in PATCH/POST bodies) — confirmed rejected by `.strict()` schemas.
- **Avatar upload** abuse (disguised MIME, oversized, missing file, non-multipart) + the rendered **ES self-service pages** (profile, welcome, bug-reports, consent gate) for i18n/console/dead-ends.

## Cross-cutting themes

- **Untranslated-ES (`[TODO]`) is systemic** — the `consent.*` namespace (gate **P1** + admin **P2**) and the global topbar (**P2**) all ship raw `[TODO]` in the default locale; the **DB published catalog mirrors the gaps**, so re-publishing alone won't fix it — the source keys must be translated.
- **Cross-origin presigned MinIO URLs in `<img src>`** cause the CSP block + upload dead-end (and recur in every module). The structural fix is a **same-origin avatar proxy** (or https MinIO) + an `onError` fallback in `UserAvatar`.
- **This module is a positive outlier:** local Zod schemas + `.strict()` + JWT-only identity mean it dodges the `ZodError`-500 and identity-from-body classes that bite other modules — a good template for the rest.

## Modules covered / NOT covered

- **Deep-audited:** `user` — all `/api/user/*` endpoints (profile, photo, preference, bug-reports +[id], consent/accept, welcome/complete) across CRUD/validation, bug-reports+photo, auth/anon/IDOR-tenancy, and the rendered ES self-service pages.
- **Not in scope this run:** every other module (per-module audit). The repo-wide gate P0 still applies.

## Not run / skipped

- `pnpm doctor:json` (Windows ESM crash), `pnpm knip:check` (not installed), DB drift (shadow-DB friction) — carried from the gate.

## Recommended fix order

1. **Consent gate ES translation** (P1 · Medium) — translate `consent.gate.*`/`consent.*` + fix mojibake + re-publish the DB catalog (blocking compliance screen in the default locale).
2. **Avatar hardening** — `file-type` magic-byte check + AV scan (security.md compliance) **and** the `UserAvatar` `onError`→initials fallback.
3. **Photo route 415/400** + **welcome idempotency** + **bug-report 404-not-403** (+ ownership-before-presign).
4. **i18n P2 batch** — topbar `[TODO]`, consent-admin namespace, welcome office-name labels.
5. Repo-wide gate (ioredis dedupe → typecheck P0).
