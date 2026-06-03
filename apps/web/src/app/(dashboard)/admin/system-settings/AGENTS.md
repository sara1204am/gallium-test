# System settings module (`/admin/system-settings`)

Superadmin-only platform-wide configuration. Five tabs (Themes, Language, Branding, Login, Consent) backed by the `system_setting` key/value table. Designed 2026-05-28; see `docs/superpowers/specs/2026-05-28-system-settings-design.md` + `docs/superpowers/plans/2026-05-28-system-settings{,-part2}.md` for the full design and rationale.

## Layout

```
system-settings/
├── layout.tsx                RSC: super_admin gate (verifies 'super_admin' role from JWT via `isSuperAdmin(claims.roles)`, calls notFound() otherwise) + breadcrumb + title + <TabBar/>
├── page.tsx                  RSC: redirects to /admin/system-settings/themes
├── tab-bar.tsx               'use client': 5 tabs (themes | language | branding | login | consent)
├── _components/              presentational units, scoped under `.ss-*` classes:
│   ├── ActionBar.tsx         Save/Discard/Saving button group (shared across tabs)
│   ├── ColorField.tsx        Color input + hex display
│   ├── FieldLabel.tsx        Label + helper text
│   ├── SuperadminBadge.tsx   Header badge "Superadmin only"
│   ├── ToggleSwitch.tsx      On/off switch
│   └── UploadZone.tsx        Drag-and-drop + click-to-pick file zone
├── themes/                   Default theme picker + Custom colors editor (light/dark tokens, Reset to Default)
│   ├── page.tsx
│   ├── themes-tab-client.tsx
│   └── theme-card.tsx
├── language/                 Default system locale (users can override in their preferences)
│   ├── page.tsx
│   ├── language-tab-client.tsx
│   └── locale-dropdown.tsx
├── branding/                 Platform name + horizontal/vertical logos + favicon + preset logos
│   ├── page.tsx
│   ├── branding-tab-client.tsx
│   ├── favicon-size-preview.tsx
│   └── preset-logo-card.tsx
├── login/                    Login screen layout (split/fullbg/solid) + background images + overlay text
│   ├── page.tsx
│   ├── login-tab-client.tsx
│   ├── layout-card.tsx
│   └── login-preview.tsx
└── consent/                  Consent screen card/banner/accent/border/font styling
    ├── page.tsx
    ├── consent-tab-client.tsx
    └── consent-preview.tsx
```

## Backend

- API: `app/api/admin/system-settings/route.ts` — `GET` all (super_admin), wrapped in `withAuth({ roles: [ROLES.SUPER_ADMIN] })`.
- API: `app/api/admin/system-settings/[section]/route.ts` — `GET` / `PUT` per section (themes, language, branding, login, consent); each `PUT` is Zod-validated by `server/http/schemas/system-settings.ts` and delegates to `put*` service functions.
- API: `app/api/admin/system-settings/upload/route.ts` — `POST` (multipart, `field` from a Zod enum) + `DELETE` (by key). On favicon upload, enqueues `enqueueFaviconResize` in the `system-settings` BullMQ queue.
- Layering (Controller→Service→Repository):
  - `server/services/system-settings.service.ts` — `getAllSystemSettings`, `putThemes`, `putLanguage`, `putBranding`, `putConsent`, `putLogin`. All writes are wrapped in `prisma.$transaction` with `systemSettingAudit` (see audit log below).
  - `server/repositories/system-settings.repository.ts` — typed read/write by `SYSTEM_SETTING_KEYS` constant.
  - `server/system-settings/upload.ts` — `uploadSystemAsset` (MIME whitelist, max bytes, sanitized filename, file-type magic check via `file-type`, `isomorphic-dompurify` for SVG), `deleteSystemAsset`.
  - `server/system-settings/constants.ts` — `SYSTEM_SETTING_KEYS` (canonical key list) + `UPLOAD_ALLOWED_MIMES` + `UPLOAD_MAX_BYTES` + `UploadField` type.
  - `server/queues/system-settings.queue.ts` — favicon resize producer (consumed by `apps/worker/src/jobs/favicon-resize.job.ts`).
  - `server/http/schemas/system-settings.ts` — Zod schemas: `themesUpdateSchema`, `languageUpdateSchema`, `brandingUpdateSchema`, `loginUpdateSchema`, `consentUpdateSchema`, `uploadFieldSchema`.
- Service test: `server/services/system-settings.service.test.ts` (covers every PUT path + audit log writes).

## Storage & cache

- All settings live in the `system_setting` table (key/value: `theme_default`, `theme_mode`, `theme_custom` (JSON), `default_locale`, `branding_logo_h`, `branding_logo_v`, `branding_favicon`, `branding_favicon_sizes` (JSON), `branding_preset`, `platform_name`, `login_layout`, `login_solid_color`, `login_overlay_text`, `login_images` (JSON), `consent_style` (JSON)).
- Uploads go to MinIO/S3 under `system/{logo-h,logo-v,favicon,login-images,consent-banner}/`.
- Read-side cache: Redis, 60 s TTL (see `i18n/request.ts` cache helper); invalidate-on-write is wired in the service layer.
- Public read API (no auth, used by `/login` and `/consent` pre-paint): `/api/public/system-settings` — see `app/api/public/system-settings/route.ts` (cached server-side via `revalidate: 0` + Redis).

## Audit

- Every `put*` writes a `systemSettingAudit` row (actor = `claims.sub`, before/after JSON, `at` timestamp).
- Audit list endpoint: `app/api/admin/system-settings/audit/route.ts` (superadmin only).

## Conventions

- **i18n namespace:** `adminPages.systemSettings` (`metaTitle`, `breadcrumb`, `title`, `subtitle`, `superadminBadge`, `tabs.{themes,language,branding,login,consent}`, plus per-tab sub-namespaces). Run `pnpm --filter @ga10/web i18n:sync` after adding keys.
- **Auth:** this module is **superadmin-only**. The layout calls `notFound()` (not 403) on non-superadmin — by design, to avoid disclosing existence. The grid card on `/admin` is the only public-surface entry; it is shown to every authenticated admin, but clicking through to a non-superadmin hits `notFound()`.
- **No-store on client fetches:** the polish commits `fddbbab` / `c46545a` set `cache: 'no-store'` on the client branding/theme fetchers, so the superadmin sees their own writes immediately.
- **Favicon resize:** upload returns the raw key; the favicon variant generation (32×32, 192×192, 512×512) is async via the `system-settings` BullMQ queue. The UI shows the resized URLs once `branding_favicon_sizes` is updated.
- **Login / Consent pre-paint:** both pages SSR their styles from `/api/public/system-settings` so the first paint matches the configured layout (no theme flash). WebSocket `system:settings-updated` broadcasts invalidate cached reads in connected clients.

## Tests

- **Unit:** `apps/web/src/server/services/system-settings.service.test.ts`.
- **E2E:** `apps/web/e2e/system-settings.spec.ts` (functional flow per tab) and `apps/web/e2e/system-settings-a11y.spec.ts` (axe-core scan + keyboard nav).
- **E2E base URL:** dev server runs on port 3650 — set `E2E_BASE_URL=http://localhost:3650` (playwright.config defaults to 3000).

## Deferred / known

- A/B testing of the `login_layout` variants (split-left vs fullbg-modal) — not built.
- Bulk import/export of all `system_setting` rows — not built.
