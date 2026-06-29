# System settings module (`/admin/system-settings`)

Superadmin-only platform-wide configuration, backed by the `system_setting` key/value table. The nav is **6 functional DOMAINS** (§7 of the improvements plan), each domain page composing its settings as **cards**: **appearance** (themes · branding · ux) · **access** (login+portal) · **localization** (language · formats) · **performance** (cache TTLs) · **data** (search/pagination/export) · **files** (upload limits). Domains are top-level routes; the per-setting client components live in their original folders (`themes/`, `branding/`, …) and are imported into the domain pages. (There is no `consent` tab — the older AGENTS.md claimed one; it never shipped. A `region`/`default_phone_region` tab was added then removed — no live consumer; date/time/timezone is now the `formats` card under localization.) Designed 2026-05-28 (`docs/superpowers/specs/2026-05-28-system-settings-design.md`); the runtime-settings extension is `docs/superpowers/plans/2026-06-18-system-settings-improvements.md`.

**Two kinds of setting:** (1) the original UI-rendered keys (themes/branding/login/locale), read into Providers at render; (2) **runtime settings** read on the server per request via `getRuntimeSettings()`/`getRuntimeValue()` (`src/server/system-settings/runtime.ts`) — upload/search/cache limits, date/time formats, etc. Each runtime key has a code default in `RUNTIME_DEFAULTS` (`constants.ts`); a missing row reproduces current behavior. The `formats` tab (`loc_date_format`/`loc_time_format`/`loc_timezone`) drives `lib/format/datetime.ts` (numeric ICU parts for SSR/client parity) via the app-global `lib/format/datetime-config.ts`, set on both server (`app/layout.tsx`) and client (`Providers.tsx`); `i18n/request.ts` also reads `loc_timezone` and the saved `default_locale` as the instance default. Deferred (not shipped here): token/idle (auth-core refactor).

## Layout

```
system-settings/
├── layout.tsx                RSC: super_admin gate (verifies 'super_admin' role from JWT via `isSuperAdmin(claims.roles)`, calls notFound() otherwise) + breadcrumb + title + <SettingsNav/>
├── page.tsx                  RSC: redirects to /admin/system-settings/appearance
├── tab-bar.tsx               'use client' SettingsNav: 6 domains (appearance | access | localization | performance | data | files)
│
│  ── DOMAIN ROUTES (RSC; each renders <SettingsCard> wrappers composing the client components below) ──
├── appearance/page.tsx       cards: themes · branding · ux
├── access/page.tsx           card: login (LoginTabClient has internal Staff/Portal sub-tabs)
├── localization/page.tsx     cards: language · formats
├── performance/page.tsx      card: performance (+ holds performance-tab-client.tsx)
├── data/page.tsx             card: search
├── files/page.tsx            card: uploads
│
├── _components/              presentational units, scoped under `.ss-*` classes:
│   ├── SettingsCard.tsx      titled card wrapper for a setting group inside a domain page (§7)
│   ├── ActionBar.tsx         Save/Discard/Saving button group (one per card)
│   ├── ColorField.tsx        Color input + hex display
│   ├── FieldLabel.tsx        Label + helper text
│   ├── NumberField.tsx       Numeric input with min/max (runtime-limit cards)
│   ├── SuperadminBadge.tsx   Header badge "Superadmin only"
│   ├── ToggleSwitch.tsx      On/off switch
│   └── UploadZone.tsx        Drag-and-drop + click-to-pick file zone
│
│  ── CLIENT COMPONENTS (no page.tsx; imported by the domain routes above) ──
├── themes/themes-tab-client.tsx + theme-card.tsx
├── language/language-tab-client.tsx + locale-dropdown.tsx
├── formats/formats-tab-client.tsx          date/time/timezone + live preview
├── branding/branding-tab-client.tsx + favicon-size-preview.tsx + preset-logo-card.tsx
├── login/login-tab-client.tsx + layout-card.tsx + login-preview.tsx + _portal-section.tsx + Portal*.tsx
├── uploads/uploads-tab-client.tsx          Upload size limits (branding/DMS/avatar MB)
├── search/search-tab-client.tsx            Search + pagination + export limits
├── ux/ux-tab-client.tsx                     Font family + UI transitions + external-avatar toggle
└── performance/performance-tab-client.tsx  Cache TTLs (server + client catalog max-age + search cache)
       each client: useQuery ['system-settings'] → NumberField/ToggleSwitch/select → putSection
```

> **Wired vs persisted (2026-06-19):** server-read keys are fully wired — uploads (`upload.ts`/`dms.service.ts`/`user-profile.service.ts`), search (`search/route.ts` clamp = the 50/100 bug fix), cache TTLs (`catalog.service`/`createListService` `ttlSettingKey`/`search-cache`), `export_row_cap`. Client-applied keys (ux ×3, page_size ×2, `cache_catalog_client_max_age_ms`) are persisted + audited + editable but their **live application via SSR layout→Providers (D4) is the remaining step**.

## Backend

- API: `app/api/admin/system-settings/route.ts` — `GET` all (super_admin), wrapped in `withAuth({ roles: [ROLES.SUPER_ADMIN] })`.
- API: `app/api/admin/system-settings/[section]/route.ts` — `PUT` per section. Sections: `themes`, `language`, `branding`, `login`, `portal` (each via a dedicated `put*`), plus the runtime sections `uploads`, `search`, `ux`, `performance`, `localization` (all via the generic `putRuntimeSection`). Each `PUT` is Zod-validated by `server/http/schemas/system-settings.ts`; an unknown section throws `unknown_section`. (No `consent` section.)
- API: `app/api/admin/system-settings/upload/route.ts` — `POST` (multipart, `field` from a Zod enum) + `DELETE` (by key). On favicon upload, enqueues `enqueueFaviconResize` in the `system-settings` BullMQ queue.
- Layering (Controller→Service→Repository):
  - `server/services/system-settings.service.ts` — `getAllSystemSettings` (now includes a `runtime` block), `putThemes/putLanguage/putBranding/putLogin/putPortal`, and `putRuntimeSection` (generic for uploads/search/ux/performance/localization). **Every `put*` wraps its upserts in `prisma.$transaction` and writes an audit row** (`auditSettingChange`, see Audit below).
  - `server/repositories/system-setting.repository.ts` — `findAllSettings`/`findSetting`/`upsertSystemSetting`, typed by `SYSTEM_SETTING_KEYS`. (File name is singular `system-setting`.)
  - `server/system-settings/runtime.ts` — `loadRawSettings`/`getRuntimeSettings`/`getRuntimeValue` (shared `system:settings:v1` cache; fallback to `RUNTIME_DEFAULTS`).
  - `server/system-settings/audit.ts` — `auditSettingChange` (writes `entity_audit_log`).
  - `server/system-settings/upload.ts` — `uploadSystemAsset` (MIME whitelist, max bytes, sanitized filename, file-type magic check via `file-type`, `isomorphic-dompurify` for SVG), `deleteSystemAsset`.
  - `server/system-settings/constants.ts` — `SYSTEM_SETTING_KEYS` (canonical key list) + `UPLOAD_ALLOWED_MIMES` + `UPLOAD_MAX_BYTES` + `UploadField` type.
  - `server/queues/system-settings.queue.ts` — favicon resize producer (consumed by `apps/worker/src/jobs/favicon-resize.job.ts`).
  - `server/http/schemas/system-settings.ts` — Zod schemas: `themesUpdateSchema`, `languageUpdateSchema`, `brandingUpdateSchema`, `loginUpdateSchema`, `portalUpdateSchema`, the runtime-section schemas (`uploadsUpdateSchema`, `searchUpdateSchema`, `uxUpdateSchema`, `performanceUpdateSchema`, `localizationUpdateSchema`), and `uploadFieldSchema`.
- Service test: `server/services/system-settings.service.test.ts` (covers every PUT path + audit log writes).

## Storage & cache

- All settings live in the `system_setting` table (key/value: `theme_default`, `theme_mode`, `theme_custom` (JSON), `default_locale`, `branding_logo_h`, `branding_logo_v`, `branding_favicon`, `branding_favicon_sizes` (JSON), `branding_preset`, `platform_name`, `login_layout`, `login_solid_color`, `login_overlay_text`, `login_images` (JSON)).
- Uploads go to MinIO/S3 under `system/{logo-h,logo-v,favicon,login-images}/` (see `UPLOAD_PREFIXES` in `upload.ts` / `UPLOAD_FIELDS` = `logoH`/`logoV`/`favicon`/`loginImage`).
- Read-side cache: a single Redis entry `system:settings:v1`, 60 s TTL (`REDIS_CACHE_KEY` / `REDIS_CACHE_TTL_SECONDS` in `constants.ts`, shared by `runtime.ts` and `getAllSystemSettings`); invalidate-on-write is wired in the service layer.
- There is **no** `/api/public/system-settings` route. The `/login` pre-paint reads settings server-side via `getSystemLoginConfig`/`getSystemBranding` in `app/_auth/AuthScreen.tsx` (both wrapped in `.catch(() => null)` so a read failure degrades to defaults).

## Audit

- Every `put*` writes one **`entity_audit_log`** row INSIDE its `$transaction` (so audit + change commit atomically): `model='system_setting'`, `entityId=<section>`, `operation='update'`, `userId=claims.sub`, `diffJson={ section, before, after }`. Helper: `server/system-settings/audit.ts`.
- There is no dedicated audit endpoint — rows surface via the generic entity-log admin views (`/admin/audit`). (`system_setting` is intentionally NOT in the Prisma audit extension's `AUDITED_MODELS`: its `upsert`/`key`-PK don't fit that path, so the service audits explicitly.)

## Conventions

- **i18n namespace:** `adminPages.systemSettings` (`metaTitle`, `breadcrumb`, `title`, `subtitle`, `superadminBadge`, `domains.{appearance,access,localization,performance,data,files}` (nav labels), `tabs.{themes,language,formats,branding,login,uploads,search,ux,performance}` (reused as card titles), plus per-setting sub-namespaces). Run `pnpm --filter @ga10/web i18n:sync` after adding keys.
- **Auth:** this module is **superadmin-only**. The layout calls `notFound()` (not 403) on non-superadmin — by design, to avoid disclosing existence. The grid card on `/admin` is the only public-surface entry; it is shown to every authenticated admin, but clicking through to a non-superadmin hits `notFound()`.
- **No-store on client fetches:** the polish commits `fddbbab` / `c46545a` set `cache: 'no-store'` on the client branding/theme fetchers, so the superadmin sees their own writes immediately.
- **Favicon resize:** upload returns the raw key; the favicon variant generation (32×32, 192×192, 512×512) is async via the `system-settings` BullMQ queue. The UI shows the resized URLs once `branding_favicon_sizes` is updated.
- **Login pre-paint:** `/login` SSRs its layout/branding via `getSystemLoginConfig`/`getSystemBranding` (server functions, not a public API) in `app/_auth/AuthScreen.tsx`, so the first paint matches the configured layout (no theme flash). Invalidation is the shared Redis key (`system:settings:v1`) cleared on write — there is no settings-specific WebSocket broadcast.

## Tests

- **Unit:** `apps/web/src/server/services/system-settings.service.test.ts`.
- **E2E:** `apps/web/e2e/system-settings.spec.ts` (functional flow per tab) and `apps/web/e2e/system-settings-a11y.spec.ts` (axe-core scan + keyboard nav).
- **E2E base URL:** dev server runs on port 3650 — set `E2E_BASE_URL=http://localhost:3650` (playwright.config defaults to 3000).

## Deferred / known

- A/B testing of the `login_layout` variants (split-left vs fullbg-modal) — not built.
- Bulk import/export of all `system_setting` rows — not built.
