# System Settings (Superadmin) — Design Spec

**Date:** 2026-05-28
**Owner:** Abel
**Scope:** New `/admin/system-settings` page with 5 tabs (Themes, Language, Branding, Login, Consent), public consumption endpoints, login + consent page rewiring, legacy `/admin/settings/theme` retirement.
**Status:** Approved (Sections 1–3) — ready for implementation plan.

---

## 1. Goals & Non-goals

### Goals

- Single superadmin-only page (`/admin/system-settings`) that controls 5 global platform aspects.
- Faithful implementation of the handoff at `tmp/admin_panel/design_handoff_system_settings/` (layouts, colors, components, live previews).
- Replace the legacy `/admin/settings/theme` editor with the new Themes tab; migrate stored custom colors.
- Wire `/login` and `/consent` to consume the new settings on first paint (SSR).
- Public unauthenticated endpoints to expose branding/login config for the pre-login UI.
- Cache reads via Redis (60 s TTL) and broadcast updates via WebSocket so logged-in clients hot-reload CSS vars.

### Non-goals

- Per-office overrides (kept out by scope decision; `user_theme_preference` per-user remains).
- Tweaks panel from the prototype (design tool only).
- Translation Manager integration (separate worktree).
- Multi-tenant branding.

---

## 2. Architecture

### Route map

| Route | Render | Notes |
|---|---|---|
| `/admin/system-settings` | RSC | Redirects to `/admin/system-settings/themes` |
| `/admin/system-settings/themes` | RSC + client tab | Theme selection + custom editor |
| `/admin/system-settings/language` | RSC + client tab | Default locale dropdown |
| `/admin/system-settings/branding` | RSC + client tab | Logos + presets + favicon |
| `/admin/system-settings/login` | RSC + client tab | Layout + images + overlay |
| `/admin/system-settings/consent` | RSC + client tab | Color/font/banner for `/consent` |
| `/admin/settings/theme` | RSC | **Redirects** to `/admin/system-settings/themes` (legacy alias) |

Shell layout lives in `app/(dashboard)/admin/system-settings/layout.tsx` (breadcrumb + page header + tab bar + card container). Tab pages mount their own client component and fetch only their slice via `useQuery(['system-settings', section])`.

### RBAC

- All API endpoints under `/api/admin/system-settings/*` use `withAuth(handler, { roles: ['superadmin'] })`.
- Services also call `enforce(roles, 'system_settings:*', 'admin')` (Casbin) for defense-in-depth.
- RSC pages do `if (!claims.roles.includes('superadmin')) notFound()` — returns 404 (does not leak existence to non-superadmins).
- Public endpoints `/api/system/branding` and `/api/system/login-config` are unauthenticated (read-only, used by `/login` SSR and favicons).

### Sidebar integration

- Extend `NavLink` type with `badge?: string` and `superadminOnly?: boolean`.
- Add entry after `bugReports` in section `administration`:
  ```ts
  { kind: 'link', href: '/admin/system-settings', icon: 'pi pi-sliders-h',
    labelKey: 'systemSettings', badge: 'NEW', superadminOnly: true }
  ```
- `SidebarNav` filters `superadminOnly` entries when `!user.roles.includes('superadmin')`.
- Badge render: 9 px / weight 700 / `rgba(255,255,255,0.22)` bg / 8 px border-radius, aligned to the right of the label.

---

## 3. Data model

### New table

```prisma
model system_setting {
  key       String   @id @db.VarChar(64)
  value     Json
  updatedAt DateTime @default(now()) @updatedAt @map("updated_at") @db.Timestamp(0)
  updatedBy String   @map("updated_by") @db.VarChar(50)
}
```

### Canonical keys (13)

| Key | Type | Default | Notes |
|---|---|---|---|
| `theme_default` | `'default'\|'ocean'\|'forest'\|'sunset'\|'custom'` | `'default'` | Active theme id |
| `theme_mode` | `'light'\|'dark'` | `'light'` | Default color scheme |
| `theme_custom` | JSON `ThemeTokens` | (handoff defaults) | Custom theme tokens (only used when `theme_default='custom'`) |
| `default_locale` | `'en'\|'es'\|'fr'\|'pt'\|'de'\|'it'\|'ar'` | `'es'` | Matches `i18n/request.ts` |
| `branding_logo_h` | `string\|null` (S3 key) | `null` | Horizontal logo |
| `branding_logo_v` | `string\|null` (S3 key) | `null` | Vertical/square logo |
| `branding_favicon` | `string\|null` (S3 key) | `null` | 512 px source |
| `branding_favicon_sizes` | `Record<'512'\|'192'\|'180'\|'32'\|'16', string>` or `null` | `null` | Written by worker after resize; consumed by `<link rel="icon">` |
| `branding_preset` | `'filled'\|'outline'\|'gradient'\|'mono'\|'rounded'\|'sharp'\|null` | `null` | Mutually exclusive with custom logos |
| `login_layout` | `'split-left'\|'split-right'\|'fullbg-modal'\|'solid-color-modal'` | `'split-right'` | |
| `login_solid_color` | `string` (hex) | `'#2563eb'` | Used only when layout=`solid-color-modal` |
| `login_overlay_text` | `string` | `''` | Optional overlay text for image layouts |
| `login_images` | `string[]` (S3 keys, ≤ 6) | `[]` | Random pick on each `/login` load (client-side) |
| `consent_style` | JSON `ConsentStyle` | (handoff defaults) | `{ cardBg, cardFg, accentColor, borderColor, fontFamily, showLogo, bannerUrl }` |

`ThemeTokens` shape:
```ts
{
  primary: string; primaryFg: string; bg: string; fg: string;
  border: string; muted: string; danger: string; radius: string;
}
```

`ConsentStyle` shape:
```ts
{
  cardBg: string; cardFg: string; accentColor: string; borderColor: string;
  fontFamily: string;
  showLogo: boolean;
  bannerUrl: string | null;     // S3 key, resolved to URL on GET
}
```

### Tables removed

- `app_theme` — colors migrated to `theme_custom` system_setting key, then table dropped.
- `user_theme_preference` — **kept** (still tracks per-user `mode` override locally).

### Casbin policy seed (idempotent)

```
p, role:superadmin, system_settings:*, admin
```

Existing `theme:*` policies removed.

---

## 4. Persistence migration

Single Prisma migration `system_settings`:

```sql
CREATE TABLE system_setting (
  key VARCHAR(64) PRIMARY KEY,
  value JSONB NOT NULL,
  updated_at TIMESTAMP(0) NOT NULL DEFAULT NOW(),
  updated_by VARCHAR(50) NOT NULL
);

-- Backfill custom theme from app_theme (global only)
INSERT INTO system_setting (key, value, updated_by)
SELECT
  'theme_custom',
  jsonb_build_object(
    'primary', primary, 'primaryFg', primary_fg, 'bg', bg, 'fg', fg,
    'border', border, 'muted', muted, 'danger', danger, 'radius', radius
  ),
  COALESCE(updated_by, 'system')
FROM app_theme
WHERE office_id IS NULL
LIMIT 1
ON CONFLICT (key) DO NOTHING;

-- Defaults for all 12 keys (idempotent)
INSERT INTO system_setting (key, value, updated_by) VALUES
  ('theme_default',          '"default"',     'system'),
  ('theme_mode',             '"light"',       'system'),
  ('default_locale',         '"es"',          'system'),
  ('branding_logo_h',        'null',          'system'),
  ('branding_logo_v',        'null',          'system'),
  ('branding_favicon',       'null',          'system'),
  ('branding_favicon_sizes', 'null',          'system'),
  ('branding_preset',        'null',          'system'),
  ('login_layout',      '"split-right"', 'system'),
  ('login_solid_color', '"#2563eb"',     'system'),
  ('login_overlay_text','""',            'system'),
  ('login_images',      '[]',            'system'),
  ('consent_style',     '{"cardBg":"#ffffff","cardFg":"#0f172a","accentColor":"#2563eb","borderColor":"#e2e8f0","fontFamily":"system-ui, -apple-system, sans-serif","showLogo":true,"bannerUrl":null}', 'system')
ON CONFLICT (key) DO NOTHING;

DROP TABLE app_theme;
```

The `app_theme` rows with non-null `office_id` are dropped silently — per-office support is out of scope (see §1 non-goals).

---

## 5. API surface

### Admin (superadmin, CSRF on mutations)

| Method | Path | Body / Query | Response |
|---|---|---|---|
| `GET` | `/api/admin/system-settings` | — | `{ themes, language, branding, login, consent }` — full read with URLs resolved |
| `PUT` | `/api/admin/system-settings/themes` | `{ defaultId, mode, customColors? }` | `{ themes: ... }` |
| `PUT` | `/api/admin/system-settings/language` | `{ locale }` | `{ language: ... }` |
| `PUT` | `/api/admin/system-settings/branding` | `{ logoHKey?, logoVKey?, faviconKey?, presetId? }` | `{ branding: ... }` |
| `PUT` | `/api/admin/system-settings/login` | `{ layout, solidColor, overlayText, imageKeys[] }` | `{ login: ... }` |
| `PUT` | `/api/admin/system-settings/consent` | `{ cardBg, cardFg, accentColor, borderColor, fontFamily, showLogo, bannerKey? }` | `{ consent: ... }` |
| `POST` | `/api/admin/system-settings/upload` | multipart `{ field, file }` | `{ key, url }` |
| `DELETE` | `/api/admin/system-settings/upload?key=…` | — | `{ ok: true }` |

`field` for uploads: `'logoH' \| 'logoV' \| 'favicon' \| 'loginImage' \| 'consentBanner'`. Storage key pattern `system/{field}/{uuid}-{filename}`.

### Public (no auth)

| Method | Path | Response | Cache |
|---|---|---|---|
| `GET` | `/api/system/branding` | `{ logoH, logoV, favicon, faviconSizes }` URLs (faviconSizes = `{ '512': url, '192': url, '180': url, '32': url, '16': url } \| null`) | `Cache-Control: public, max-age=300, s-maxage=86400` |
| `GET` | `/api/system/login-config` | `{ layout, solidColor, overlayText, imageUrls[] }` | same |

Public endpoints filter the dataset — they never expose raw S3 keys, only presigned GET URLs with 24 h TTL.

### Cache & invalidation

- Redis key `system:settings:v1` (TTL 60 s) — service `getSystemSettings()` reads it; on miss, loads from DB and writes.
- Each `PUT` deletes the key + publishes `system_settings:updated` on Redis.
- `theme_default` / `theme_mode` / `theme_custom` changes also publish on existing `theme:updated:global` channel so live clients hot-reload CSS vars (keep parity with current ThemeSelector behavior).
- `default_locale` changes additionally delete the `i18n` cache key referenced in `apps/web/src/i18n/request.ts` (60 s TTL).

---

## 6. UI components & tabs

### Shell

`app/(dashboard)/admin/system-settings/layout.tsx` (RSC):
- Breadcrumb: `Gallium / Admin / System Settings`.
- Page header: title 22 px / weight 700 + subtitle + red `Superadmin only` badge (`#fef2f2` / `#fecaca` / `#dc2626`).
- Tab bar card: `--color-bg` bg + 1 px border + 10 px radius + soft shadow. Tab buttons 14 / 16 / 12 px padding; active = `--color-primary` text + bottom border.

### Shared components (`/admin/system-settings/_components/`)

- `UploadZone.tsx` — props `{ label, sublabel, accept, onFile, onClear, preview, hint }`. Dashed border, drag-over highlight, preview img, remove ✕ button.
- `ColorField.tsx` — label + 34 px color swatch input + flex hex text input.
- `ToggleSwitch.tsx` — 42 × 24 px pill.
- `FieldLabel.tsx` — 11 px uppercase / `--color-muted`.
- `ActionBar.tsx` — flex row, right-aligned, secondary + primary button.
- `SuperadminBadge.tsx` — for the page header.

All client components use `useTranslations()` (next-intl). No hardcoded strings.

### Tab: Themes (`themes/page.tsx`)

- Header: h3 + light/dark pill segmented toggle.
- 5-column grid of `ThemeCard` (default, ocean, forest, sunset, custom).
- Each card: `MiniPreview` (118 px) + 7-color swatch strip + name + "Set default" button + 3 px accent bottom bar. Active state = `--color-primary` border + `0 0 0 3px {primary}22` shadow.
- `CustomColorEditor` (visible only when `defaultId='custom'`): 4-col grid of ColorField + radius input + info footer with code refs + auto-dark note.
- Helper `autoDarkColors(lightTokens)` replicates the HSL algorithm in `tmp/admin_panel/design_handoff_system_settings/admin/theme-tab.jsx` (`autoDarkColors()`).
- Action bar: Reset to defaults + Save Changes. Save → PUT, toast, invalidate cache, publish `theme:updated` for hot reload.

### Tab: Language (`language/page.tsx`)

- Container `max-width: 520 px`.
- Custom `LocaleDropdown` (not native `<select>`): full-width trigger, dropdown with flag emoji (22 px) + native name + English name + check on active. Outside-click close. ESC close.
- Info callout box referencing `i18n/request.ts` + 60 s Redis TTL.
- Save button. PUT → toast + invalidate i18n cache.

### Tab: Branding (`branding/page.tsx`)

- Logo section: 2-col grid of `UploadZone` (horizontal + vertical/square).
- Preset section: 6-col grid of `PresetLogoCard` (filled, outline, gradient, mono, rounded, sharp).
  - Each card renders the corresponding "G" mark variation inline (SVG).
  - Active = `--color-primary` border + checkmark badge.
  - Disabled (opacity 0.38, `cursor: not-allowed`) when any custom logo upload exists.
- Warning banner appears when presets are disabled.
- Favicon section (after `<hr>`): UploadZone + `FaviconSizePreview` showing 5 boxes (512 / 192 / 180 / 32 / 16 px proportional).
- Action bar: Discard changes + Save Branding.
- On favicon save (PUT branding with `faviconKey`), enqueue `generate-favicon-sizes` BullMQ job. While `branding_favicon_sizes` is still `null` (job pending), `<link rel="icon">` falls back to the source key. Once the job completes and writes the size map, subsequent SSR renders pick the per-size URLs.

### Tab: Login (`login/page.tsx`)

- Layout: `display: flex; gap: 32px`. Left = controls, right = fixed `LoginPreview` (360 × 230 px).
- `LayoutSelector`: 2×2 grid of `LayoutCard`. Each card has a 70 px thumbnail schematic built from colored strips.
- Conditional controls:
  - If layout = `solid-color-modal`: `ColorField` for `solidColor`.
  - Else: image upload grid (up to 6 thumbnails 82 × 60 px with remove ✕, + dashed add button).
- `OverlayTextInput` full-width.
- `LoginPreview` updates in real time as state changes (mini form card + image panel + overlay text).
- Save → PUT.

### Tab: Consent (`consent/page.tsx`)

- Layout: `display: flex; gap: 36px`. Left = controls, right = fixed 300 px `ConsentPreview` card.
- 2×2 grid of `ColorField` (cardBg, cardFg, accentColor, borderColor).
- `FontFamilySelect` — System UI, Inter, Lato, Roboto, Poppins, Noto Sans. Google fonts lazy-loaded via `next/font/google` per selection.
- `ToggleSwitch` for `showLogo`.
- `UploadZone` for banner.
- `ConsentPreview`: 300 px card showing banner (80 px) + logo (34 × 34, accentColor bg) + title "Staff Terms & Conditions" + version "v2.4 · May 2026" + numbered list mock + Decline / Accept buttons. All colors / font / logo reflect live state.
- Save → PUT.

---

## 7. Consumption wiring (`/login`, `/consent`, sidebar, favicon)

### `/login`

Rewrite `apps/web/src/app/login/page.tsx`:
1. RSC fetches `getSystemLoginConfig()` and `getSystemBranding()` server-side (no client HTTP round-trip for first paint).
2. Render one of 4 layouts:
   - `split-left` — image panel 60 % left + form 40 % right.
   - `split-right` — form 40 % left + image panel 60 % right (current location-equivalent).
   - `fullbg-modal` — full-bleed image background + frosted-glass card centered.
   - `solid-color-modal` — solid bg + white centered card.
3. Image picked client-side (random of `imageUrls` on mount) so SSR is deterministic but UX has variety.
4. Overlay text rendered when present + image layout — centered semi-transparent box (`rgba(0,0,0,0.48)`, backdrop-blur 6 px, italic, 72 % width of image area).
5. Branding logo (`logoH`) shown above the form.
6. Fallback: if no config rows (fresh install), use the current organic-blobs layout to avoid regression.

Extract: `LoginShellLayouts/SplitLeft.tsx`, `SplitRight.tsx`, `FullBgModal.tsx`, `SolidColorModal.tsx`. `LoginForm.tsx` unchanged.

### `/consent`

Rewrite `apps/web/src/app/(dashboard)/consent/page.tsx`:
1. RSC fetches `getSystemConsentStyle()` + `getSystemBranding()`.
2. Pass `style + branding` to `ConsentClient`.
3. `ConsentClient` applies all colors / font via inline styles; renders banner if `bannerUrl`; renders logo if `showLogo` (using `accentColor` bg + `logoV`).
4. Fallback to handoff defaults.

### Sidebar logo & favicon

- `AppShell/Sidebar` brand header: if `branding_logo_v` is set, render `<img>` (28 × 28, contained); else current "G" letterform. Reads via `useQuery(['system-branding'])` in `AppShell` client.
- `app/layout.tsx` extends `generateMetadata()` with `icons: { icon: branding.favicon }` from `getSystemBranding()`.

---

## 8. Server layer

### Services (`src/server/services/system-settings.service.ts`)

```ts
getAllSystemSettings(ctx): Promise<AllSettingsDto>
getSystemBranding(ctx): Promise<BrandingDto>           // public-safe (URLs only)
getSystemLoginConfig(ctx): Promise<LoginConfigDto>     // public-safe (URLs only)
getSystemConsentStyle(ctx): Promise<ConsentStyleDto>
putThemes(ctx, roles, userId, input): Promise<ThemesDto>
putLanguage(ctx, roles, userId, input): Promise<LanguageDto>
putBranding(ctx, roles, userId, input): Promise<BrandingDto>
putLogin(ctx, roles, userId, input): Promise<LoginDto>
putConsent(ctx, roles, userId, input): Promise<ConsentDto>
uploadSystemAsset(ctx, roles, userId, field, file): Promise<{ key, url }>
deleteSystemAsset(ctx, roles, userId, key): Promise<void>
```

All write services:
1. Enforce `superadmin` via Casbin (`enforce(roles, 'system_settings:*', 'admin')`).
2. Validate via Zod (already at route handler) — but service re-validates value envelope.
3. Persist via repo `upsertSystemSetting(prisma, key, value, userId)`.
4. Invalidate Redis cache (`DEL system:settings:v1`).
5. Publish `system_settings:updated` (+ `theme:updated` / locale invalidation as applicable).

### Repository (`src/server/repositories/system-setting.repository.ts`)

```ts
findAllSettings(prisma): Promise<Record<SystemSettingKey, JsonValue>>
findSetting(prisma, key): Promise<JsonValue | null>
upsertSystemSetting(prisma, key, value, updatedBy): Promise<void>
```

### Zod schemas (`src/server/http/schemas/system-settings.ts`)

One schema per section, `.strict()` so unknown fields rejected:
- `themesUpdateSchema`
- `languageUpdateSchema`
- `brandingUpdateSchema`
- `loginUpdateSchema`
- `consentUpdateSchema`
- `uploadFieldSchema` enum

### Upload validation

- Max size 2 MB per file.
- MIME allowlist: `image/png`, `image/jpeg`, `image/webp`, `image/svg+xml`.
- Magic-byte verification with `file-type`. Reject mismatched extension / MIME.
- SVG sanitized with `isomorphic-dompurify` before storage.
- Storage key: `system/{field}/{uuid}-{sanitizedFilename}`.

---

## 9. Worker

New BullMQ queue `system-settings`. New job:

`generate-favicon-sizes`
- Input: `{ sourceKey: string }`
- Reads source from MinIO; resizes with `sharp` to 512 / 192 / 180 / 32 / 16 px PNG; uploads each to `system/favicon/sizes/{size}-{filename}`.
- Writes resulting size→key map into `system_setting.branding_favicon_sizes` (canonical key from §3).
- Public `/api/system/branding` exposes the size map as `faviconSizes` so `<link rel="icon" sizes="32x32">` etc. resolve directly to the right size.

Failure path: job retries 3×; on permanent failure, log error and keep source-only behavior.

---

## 10. Dependencies

Add to `apps/web/package.json`:
- `sharp` (favicon resize; runtime + worker)
- `file-type` (magic-byte mime detection)

Already present:
- `isomorphic-dompurify` (used elsewhere; reuse for SVG)
- `@aws-sdk/client-s3`, `@aws-sdk/s3-request-presigner`
- `bullmq`, `casbin`, `next-intl`, `react-hook-form`, `zod`

---

## 11. File structure

```
apps/web/src/
  app/
    (dashboard)/admin/system-settings/
      layout.tsx
      page.tsx                            # redirect → /themes
      _components/
        UploadZone.tsx
        ColorField.tsx
        ToggleSwitch.tsx
        FieldLabel.tsx
        ActionBar.tsx
        SuperadminBadge.tsx
      themes/
        page.tsx
        themes-tab-client.tsx
        theme-card.tsx
        mini-preview.tsx
        custom-color-editor.tsx
        auto-dark-colors.ts
      language/
        page.tsx
        language-tab-client.tsx
        locale-dropdown.tsx
      branding/
        page.tsx
        branding-tab-client.tsx
        preset-logo-card.tsx
        favicon-size-preview.tsx
      login/
        page.tsx
        login-tab-client.tsx
        layout-card.tsx
        layout-thumbnails.tsx
        login-preview.tsx
      consent/
        page.tsx
        consent-tab-client.tsx
        consent-preview.tsx
        font-family-select.tsx

    api/
      admin/system-settings/
        route.ts                          # GET all
        [section]/route.ts                # PUT
        upload/route.ts                   # POST + DELETE
      system/
        branding/route.ts                 # public GET
        login-config/route.ts             # public GET

    (dashboard)/admin/settings/theme/page.tsx   # → redirect('/admin/system-settings/themes')

    login/
      page.tsx                            # rewritten (RSC + 4 layouts)
      LoginShellLayouts/
        SplitLeft.tsx
        SplitRight.tsx
        FullBgModal.tsx
        SolidColorModal.tsx

    (dashboard)/consent/
      page.tsx                            # rewritten (reads consent_style)
      consent-client.tsx                  # accepts style prop

  server/
    services/system-settings.service.ts
    services/system-settings.service.test.ts
    repositories/system-setting.repository.ts
    http/schemas/system-settings.ts

  components/AppShell/index.tsx           # NAV update + badge + superadminOnly filter

  messages/{en,es,fr,pt,de,it,ar}.json    # ~80 new keys (es+en written, others stubs)

apps/worker/src/
  jobs/generate-favicon-sizes.ts
  jobs/generate-favicon-sizes.test.ts

apps/web/prisma/migrations/<timestamp>_system_settings/migration.sql
apps/web/prisma/schema.prisma             # +system_setting, -app_theme
```

### Files removed

- `apps/web/src/app/api/admin/theme/route.ts`
- `apps/web/src/server/services/theme.service.ts` + test
- `apps/web/src/server/repositories/app-theme.repository.ts`
- `apps/web/src/app/(dashboard)/admin/settings/theme/theme-editor-client.tsx`

---

## 12. Internationalization

~80 new translation keys grouped under `adminPages.systemSettings.{themes,language,branding,login,consent}` plus `navigation.items.systemSettings`. Procedure:
1. Write full `es.json` and `en.json` blocks.
2. Add stub keys (English value) to the other 5 locales so the app does not throw at runtime.
3. Translation Manager rebuild (separate worktree) will fill stubs later via AI.

---

## 13. Testing strategy

### Unit (Vitest)

- `system-settings.service.test.ts` — get/put each section, Zod rejection, cache hit/miss, superadmin enforcement, Redis pub events.
- `system-setting.repository.test.ts` — upsert by key, batch get.
- `auto-dark-colors.test.ts` — HSL derivation parity with handoff prototype.
- `generate-favicon-sizes.test.ts` — sharp resize at 5 sizes; PNG output.

### Integration (Vitest + real Prisma test DB + MinIO test)

- Upload flow: POST upload → S3 put → key save → public GET URL works.
- Migration: backfill of `app_theme` legacy row into `theme_custom`.

### E2E (Playwright) — `tests/e2e/system-settings.spec.ts`

1. **RBAC** — admin (non-super) cannot see sidebar entry; direct nav → 404.
2. **Themes** — select Ocean, save, reload, CSS `--color-primary` = `#0891b2`.
3. **Themes / Custom** — change primary, autoDarkColors derives dark variant matches expected.
4. **Language** — set to `fr`, reload `/login`, UI in French.
5. **Branding / upload OK** — PNG accepted; presets disabled; sidebar shows custom logo.
6. **Branding / upload reject** — `.exe` renamed to `.png` rejected (magic-byte check).
7. **Login** — `fullbg-modal` + 2 images + overlay text → save → logout → `/login` renders correctly.
8. **Consent** — accentColor + showLogo + banner → save → `/consent` renders styled card.
9. **Toast feedback** — success / error / validation surface in toast.

### Accessibility (Playwright + axe-core)

- `system-settings-a11y.spec.ts` — axe on each tab; keyboard nav across tab bar (arrow keys); focus trap in locale dropdown.

### Visual regression (Playwright `toHaveScreenshot`)

- One snapshot per tab in default state.
- One per login layout.
- One consent preview at default colors.

---

## 14. Security considerations

- All admin endpoints behind `withAuth({ roles: ['superadmin'] })` + Casbin.
- CSRF double-submit token required on all mutations (already standard).
- Public endpoints return only resolved URLs (presigned 24 h, never raw keys).
- Public endpoint responses include `Cache-Control: public, max-age=300, s-maxage=86400` so edges can cache.
- Upload pipeline: size limit, MIME allowlist, magic-byte verification, SVG sanitization.
- No PII written to system settings; no logging of full settings payload (could include hex codes + URLs only — safe).

---

## 15. Performance

- Redis cache `system:settings:v1` TTL 60 s; reads cost ~1 ms cached.
- `/login` SSR fetches 2 keys (branding + login config) from cache; first paint stays ≤ 100 ms additional latency cold path.
- `theme:updated` WebSocket parity preserved → no full reload required after admin save.
- Background favicon resize off-request; site usable instantly post-upload.

---

## 16. Implementation plan (single-pass)

Ordered to keep merge units coherent — no checkpoints; all in one worktree:

1. **DB & contracts.** Prisma migration + Zod schemas + service + repo + Casbin seed.
2. **APIs.** GET / PUT admin per section; POST / DELETE upload; public branding + login-config.
3. **Worker.** `generate-favicon-sizes` job + queue wiring.
4. **UI shell.** Layout, breadcrumb, tab bar, redirect page, shared components.
5. **Tabs.** Themes → Language → Branding → Login → Consent.
6. **Sidebar & AppShell.** NAV entry, badge, superadminOnly filter, sidebar logo.
7. **Consumption.** Rewire `/login`, `/consent`, favicon metadata.
8. **i18n.** es + en full keys; stub keys for the other 5 locales.
9. **Legacy cleanup.** Drop `app_theme` references, delete legacy theme service / route / editor; redirect `/admin/settings/theme`.
10. **Tests.** Unit + integration + Playwright E2E + a11y + visual regression.
11. **Verification.** `pnpm -w typecheck`, `pnpm -w lint`, `pnpm -w test`, `pnpm dev` smoke + Playwright run.

---

## 17. Open follow-ups (post-MVP)

- Per-office overrides (if multi-tenant need arises).
- Theme custom dark-mode manual editor (currently auto-derived).
- Audit log of system_setting changes (could reuse existing `entity_audit_log`).
- Translation Manager (separate worktree) to fill stub locales.
