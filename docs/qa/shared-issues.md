# QA — Shared / systemic issues

These findings repeat across multiple modules. **Fix once here; it clears the linked finding in every module report.** Each module report links back here from its local finding via `(shared: SHARED-00X)`.

> **Line-number caveat:** line numbers are as-of the commit noted on each module report and may have drifted. The **function/symbol name is the primary anchor** — locate by symbol, not by line.

The machine-readable map (which finding IDs belong to each shared issue) lives in [`findings.json`](findings.json) under `sharedIssues`.

---

## SHARED-001 — Duplicate ioredis/bullmq → typecheck fails (TS2345) · P0 · High

- **Affects:** `TOT-P0-001`, `BEN-P0-001` (repo-wide — blocks the build for every module).
- **What:** `pnpm typecheck` emits 98 `TS2345` errors on BullMQ Redis connections; `tsc --noEmit` exits 2 → build blocked.
- **Root cause:** A duplicate `ioredis` install (root vs bullmq's nested copy) yields two distinct Redis class identities. The root `pnpm.overrides` pin does **not** dedupe bullmq's nested copy.
- **Fix:** Dedupe `ioredis` to a single pinned version across bullmq's nested install (e.g. extend `pnpm.overrides`/`resolutions` to cover the nested path, or align the bullmq version) so a single `ioredis` resolves.
- **Verification:** `pnpm typecheck` → 0 errors, exit 0.

```bash
pnpm typecheck
# expect: 0 errors, exit 0  →  actual: 98 TS2345 errors, exit 2
```

---

## SHARED-002 — `instanceof ZodError` across the @ga10/shared bundle boundary → 500 instead of 400 · P1 · Medium

- **Affects:** `TOT-P1-005`, `TOT-P1-008`, `FE-P1-002` (form-engine submit + the whole portal surface + any route validating with an `@ga10/shared` schema).
- **What:** Any schema-invalid payload to these routes returns **500** instead of a **400** with field errors.
- **Root cause:** Next bundles a separate `zod` instance for `@ga10/shared`. A schema built in the shared package throws *that* package's `ZodError`, which is **not an instance** of the app's imported `ZodError`, so the `catch (instanceof ZodError) → 400` branch is skipped and the error falls through to a generic 500.
- **Fix:** Detect `ZodError` **structurally** (`err?.name === 'ZodError'` / presence of `.flatten`) instead of `instanceof`, **or** dedupe `zod` to a single instance across the app and `@ga10/shared`. One structural fix covers every affected route.
- **Acceptance test:** `POST /api/form-engine/submit` (and the portal routes) with a schema-invalid body returns **400** with field-level errors, never 500.

```bash
curl.exe -s -o /dev/null -w "%{http_code}\n" -b cookies.txt -H "x-csrf-token: $CSRF" \
  -X POST "http://localhost:3650/api/form-engine/submit" -H "Content-Type: application/json" \
  -d '{"values":{"full_name":123}}'
# expect: 400  →  actual: 500
```

---

## SHARED-003 — Role-name string match `superadmin` vs the seeded `super_admin` · P1 · Medium

- **Affects:** `TOT-P1-006`, `RPT-P1-004`.
- **What:** The top `super_admin` role silently sees **0 rows** in office-scoped surfaces (reports datasources, previews, broadcasting).
- **Root cause:** `isAdminUser()` matches `role.name IN ('admin','superadmin')`, but the seeded role name is `super_admin` (underscore). The admin-bypass never fires, so the top role is office-scoped to its (empty HQ) office set and **fails closed** to 0 rows.
- **Fix:** Match the canonical seeded name `super_admin` — centralize on a shared `ROLES.SUPER_ADMIN` constant and replace every `'superadmin'` literal (`office-scope.ts:43` and siblings).
- **Acceptance test:** `POST /api/reports/datasources/preview` as `super_admin` returns the **same** row count as `admin`.

---

## SHARED-004 — `PUBLIC_PATHS` omissions block documented-public endpoints · P0 · High

- **Affects:** `TOT-P0-002`, `TOT-P2-005`, `FE-P0-001`, `RPT-P1-005`, `RPT-P2-006`.
- **What:** Endpoints designed to be reached **without a staff cookie** are 401/307'd at the edge before their handler runs:
  - `/f/[token]` + `/api/forms/public/[token]` → anonymous form flow dead (**P0**).
  - `/api/reports/v1/*` → the entire Report-as-API unreachable for its cookieless API-key clients (**P1**).
  - `/api/reports/verify/[hash]` + `/api/reports/pki/crl` → programmatic hash-verify + CRL fetch blocked (**P2**).
- **Root cause:** `middleware.ts` `PUBLIC_PATHS` omits these prefixes, so the staff edge gate returns `apiUnauthorized()` / a `/login` redirect before the handler can apply its own token/api-key credential.
- **Fix:** Add `/f`, `/api/forms/public`, `/api/reports/v1`, `/api/reports/verify`, `/api/reports/pki/crl` to `PUBLIC_PATHS`. The handler keeps enforcing the token/api-key — the edge must only stop short-circuiting them.
- **Note (chains with SHARED — anonymous validation):** once `/api/forms/public` is reachable, the public standalone submit (`TOT-P1-004` / `FE-P0-002`) must also re-validate with `buildResponseSchema(...).strict()` or it becomes an anonymous data-injection P0.
- **Acceptance test:** anonymous (empty cookie jar) `GET /api/forms/public/<validToken>` → 200; `GET /f/<token>` → 200 (not 307→/login); `GET /api/reports/v1/<slug>` with a valid `x-api-key` reaches the handler.

```bash
curl.exe -s -o /dev/null -w "%{http_code}\n" "http://localhost:3650/api/forms/public/<validToken>"
# expect: 200  →  actual: 401 (or 307 to /login)
```

---

## SHARED-005 — CSP blocks cross-origin MinIO (avatar / upload / preview) in dev · P1 · Medium

- **Affects:** `TOT-P2-017`, `BEN-P2-013`, `USR-P2-008`, `USR-P2-009`, `DMS-P1-003` (upload **dead** in dev — P1), `DMS-P2-006`.
- **What:** Avatars don't render, document **uploads fail silently**, and inline PDF/image preview is blank — all in dev.
- **Root cause:** MinIO is served over `http://localhost:9200`, but the dev CSP only allows `https:` (and same-origin) on `img-src` / `connect-src` / has no `frame-src`. The browser blocks the presigned cross-origin `http` request (XHR PUT for upload, `<img>`/`<iframe>` for display). Some seed avatar keys are also stored **double-wrapped** as a full URL.
- **Fix:** Add the dev MinIO origin to `img-src`, `connect-src`, and a `frame-src` in `buildCsp` (dev branch) **or** serve MinIO over `https` in dev / proxy through a same-origin endpoint. Also add an `onError` fallback (initials / placeholder) on avatar + preview elements, and fix the seed so the avatar key is a plain object key. Prod MinIO is `https`, so this is a dev-scheme gap — but it makes upload/preview untestable locally.
- **Acceptance test:** `buildCsp({dev:true})` `connect-src`/`img-src`/`frame-src` include the MinIO origin; the presigned XHR PUT and the `<img>`/`<iframe>` load.

---

## SHARED-006 — Upload validation gap: no magic-byte check, no AV scan · P1 · Medium

- **Affects:** `USR-P2-002`, `DMS-P1-002`, `FE-P2-001`.
- **What:** Uploads (avatar, DMS document, form-engine file) are accepted and stored/served as a **trusted type** based only on the **client-supplied** MIME/filename — a disguised payload (text bytes named `*.pdf`, signature-less HTML/SVG) passes, and there is **no real antivirus scan** in the request path before the object is marked clean/usable.
- **Root cause:** The confirm/upload paths validate `file.type`/filename (and `storage.exists()`), never re-deriving the MIME from the **stored bytes** via magic-byte sniffing, and `scanStatus` is set from a filename regex rather than a real ClamAV pass. `fileTypeFromBuffer` returns `undefined` for signature-less content, so that branch is skipped.
- **Fix:** Re-derive the MIME via magic bytes on the stored object, reconcile the actual byte size against the cap, **explicitly reject signature-less content** (or whitelist it narrowly), and run the real ClamAV job before marking `CLEAN`/serving. `security.md` mandates this.
- **Acceptance test:** uploading a text file with `type=image/png` (or `application/pdf`) is rejected `400 invalid_mime`, is **not** persisted, and `scanStatus` is never `CLEAN` until a real AV pass.

---

## SHARED-007 — `[TODO]`/`[NEEDS REVIEW]` i18n leakage in the default ES locale · P2 · Low

- **Affects:** `TOT-P2-015`, `BEN-P2-009`, `BEN-P2-010`, `OFF-P2-010`, `USR-P1-001` (the `/consent` gate is fully untranslated — **P1**), `USR-P2-005`, `USR-P2-006`, `DMS-P1-004`, `DMS-P2-007`, `FE-P2-002`, `RPT-P2-009`, `INB-P2-010`.
- **What:** The `es` bundle ships ~2179 `[TODO]` + ~90 `[NEEDS REVIEW]` keys that **leak literal English / raw placeholders** to visible UI — the app-shell topbar (`[TODO] Search…`, `Help & support`, `Open AI assistant`), the command palette, the entire `consent.*` gate (~230 keys, with UTF-8 mojibake), `dashboardPages.dms.*` (29 keys), `formEngine.*`/`forms.*` (1066 keys incl. the public-form renderer), `reports.signature.*` (13 keys), and module-local CTAs.
- **Distinct sub-class (not message-catalog):** some strings are **hardcoded English in static schemas** (`_browser-schema.tsx` column headers, `beneficiary-form-schema.ts` field labels, `OFFICE_TYPE_LABELS`) that never reach `useTranslations()` at all — see `BEN-P1-004`/`BEN-P1-005`/`OFF-P2-008`. Those can't be fixed by translating the catalog; the strings must be routed through `useTranslations()` first.
- **Fix:** Translate the `[TODO]`/`[NEEDS REVIEW]` keys in `es.json` (+ the 6 peer locales) — **renderer / gate / topbar keys first** — re-publish the DB catalog, and route hardcoded static-schema strings through `useTranslations()`. Add a **CI gate** that fails when any `[TODO]`/`[NEEDS REVIEW]`-prefixed key resolves to a visible string in the default `es` locale.
- **Acceptance test:** a CI gate fails when a `[TODO]`/`[NEEDS REVIEW]` string resolves to visible text in `es`; the rendered `/consent`, `/dms`, `/admin/form-engine`, `/f/<token>` pages contain no `[TODO]` substring.
