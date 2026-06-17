---
description: Re-brand the platform — change colors, logo, favicon, platform name, or theme presets. Use when the user asks to re-brand, white-label, change the look, swap the logo, or adjust the color scheme.
---

# Re-brand the Platform

The platform ships a **complete branding system already**. Most re-brands need
**zero code** — they're done in the admin UI. Reach for code only to add a new
named preset or change the product's baked-in default. Read the decision rule
before touching any file.

## Two meanings of "branding"

- **Branding** = logo + favicon + platform name → Admin → System Settings → **Branding** tab
- **Theme** = colors + radius + light/dark → Admin → System Settings → **Themes** tab

## Decision rule (pick the smallest path)

| The user wants… | Path | Touches code? |
| --- | --- | --- |
| New colors / logo / name for **this deployment** | Admin UI (Branding + Themes tabs) | **No** |
| A new **named theme preset** shipped to everyone | `lib/theme.ts` + `app/globals.css` | Yes |
| Change the **default brand baked into the product** | tokens in `gallium.css` + `globals.css`, `constants.ts`, static assets | Yes |

When in doubt, lead with the no-code Admin path and only escalate if the user
needs it shipped in source.

## Inputs to gather

- **Scope**: one deployment (use Admin UI) vs the product default (edit source)?
- **Which assets**: logo (H and/or V), favicon, platform name, colors, radius?
- **Target colors**: primary + light/dark intent (dark is auto-derived if not given).

## Path A — No-code re-brand (Admin UI)

This is the default. No file edits.

1. **Branding tab** (`/admin/system-settings/branding`): upload `logoH`
   (header/topbar) and/or `logoV` (collapsed sidebar), upload a favicon
   (auto-resized to 5 sizes by a background job), set the platform name, or pick
   one of 6 built-in logo presets. Uploading a custom logo disables presets.
2. **Themes tab** (`/admin/system-settings/themes`): pick a built-in preset
   (Default / Ocean / Forest / Sunset) **or** Custom (7 color pickers + radius);
   toggle light/dark. Dark colors auto-derive from light via `autoDarkColors()`.
3. Save. Settings persist to the `system_setting` table, cache in Redis, and
   broadcast via pub/sub — open tabs pick up the change.

Only super-admins can upload assets (enforced server-side). Uploads are MIME
magic-byte checked, SVGs sanitized with DOMPurify, capped at 2 MB.

## Path B — Add a named theme preset (shipped to everyone)

1. Add the preset to `THEMES` in `apps/web/src/lib/theme.ts` (give it an `id`,
   light + dark color sets). The `id` becomes a `ThemeId`.
2. Add a matching `[data-theme="<id>"] { --color-*: … }` block in
   `apps/web/src/app/globals.css`, and a `[data-theme="<id>"][data-mode="dark"]`
   block — follow the existing `ocean` / `forest` / `sunset` blocks exactly.
3. Keep the `--g-*` and `--color-*` layers in parity (see **Token layers**).
4. The Themes tab renders presets from `THEMES` automatically — no UI edit needed.

## Path C — Change the baked-in default brand (product-level)

1. **Default colors**: edit the `:root` (light) and `[data-mode="dark"]` blocks in
   `apps/web/src/styles/gallium.css` (`--g-*`) **and** `apps/web/src/app/globals.css`
   (`--color-*`). Both must move together.
2. **Default name**: `DEFAULT_PLATFORM_NAME` in
   `apps/web/src/server/system-settings/constants.ts`.
3. **Static assets**: `apps/web/public/favicon.svg`, `apps/web/public/icons/*`,
   and `apps/web/public/manifest.json` (`name`, `short_name`, `theme_color`).
4. **Scoped surfaces**: auth screens (`apps/web/src/styles/auth.css`, `--c-*` under
   `.auth-root`) and the beneficiary portal (`apps/web/src/styles/portal.css`,
   `.portal-root`) have their own token layers — update if the default brand
   should reach them too.

## Token layers (keep in sync)

- `--g-*` — Gallium design system, the staff app's primary tokens →
  `apps/web/src/styles/gallium.css` (`:root` + `[data-mode="dark"]`).
- `--color-*` — app layer + PrimeReact bridge + `[data-theme]` presets →
  `apps/web/src/app/globals.css`. The PrimeReact bridge maps `--primary-color` /
  `--surface-*` to these, so PrimeReact components re-theme automatically.
- `--c-*` (`.auth-root`) and the `.portal-root` set are **scoped** layers that
  bridge to `--color-*`; only touch them for auth/portal-specific brand.
- Dark mode is `[data-mode="dark"]`; preset palette is `[data-theme="<id>"]`. An
  anti-FOUC inline script in `app/layout.tsx` sets both before first paint.

## Key files

| Concern | File |
| --- | --- |
| Branding admin UI | `apps/web/src/app/(dashboard)/admin/system-settings/branding/branding-tab-client.tsx` |
| Themes admin UI | `apps/web/src/app/(dashboard)/admin/system-settings/themes/themes-tab-client.tsx` |
| Branding read/write service | `apps/web/src/server/services/system-settings.service.ts` (`getSystemBranding`, `putBranding`, `BrandingDto`) |
| Asset upload route (super-admin) | `apps/web/src/app/api/admin/system-settings/upload/route.ts` |
| Asset upload service | `apps/web/src/server/system-settings/upload.ts` (`uploadSystemAsset`, `deleteSystemAsset`) |
| Branding/theme constants | `apps/web/src/server/system-settings/constants.ts` (`DEFAULT_PLATFORM_NAME`, `UPLOAD_MAX_BYTES`, `UPLOAD_ALLOWED_MIMES`, `FAVICON_SIZES`) |
| Public branding API | `apps/web/src/app/api/system/branding/route.ts` |
| Public theme API | `apps/web/src/app/api/system/theme/route.ts` |
| Theme source of truth | `apps/web/src/lib/theme.ts` (`THEMES`, `applyTheme`) |
| Dark auto-derivation | `apps/web/src/lib/theme-utils.ts` (`autoDarkColors`) |
| `--g-*` tokens | `apps/web/src/styles/gallium.css` |
| `--color-*` + presets | `apps/web/src/app/globals.css` |
| Auth / portal scoped tokens | `apps/web/src/styles/auth.css`, `apps/web/src/styles/portal.css` |
| Brand consumers | `apps/web/src/components/AppShell/index.tsx` (`useSystemBranding`), `apps/web/src/app/_auth/AuthScreen.tsx`, `apps/web/src/app/layout.tsx` (`generateMetadata`) |

## Known gaps (still hardcode "Gallium")

These do **not** read system branding — fix them explicitly if a re-brand must be
total:

- `apps/web/public/manifest.json` — static name / icons / `theme_color`.
- `apps/web/src/app/(portal)/portal/(app)/onboarding/page.tsx` — hardcoded "G" + "Gallium".
- Some page `metaTitle` i18n keys embed "Gallium" (see `add-translation-key`).

## Not yet supported (extension work, don't fake it)

Custom fonts, custom-CSS injection, and multi-tenant per-domain themes are **not**
in the system. If asked, scope them as new features — don't pretend a setting exists.

## Rules to apply

- `storage.md` — asset uploads go through the `Storage` adapter.
- `security.md` — keep the super-admin gate, MIME magic-byte check, SVG sanitize.
- `i18n.md` — platform name in titles must flow through translations, not hardcode.

## Validation

- Save in the admin UI → reload → new logo / colors / name appear.
- Light **and** dark both render correctly (toggle `data-mode`).
- PrimeReact components (buttons, inputs, dialogs) pick up the new primary color.
- No flash of the old theme on first paint (anti-FOUC script).
- Favicon shows the new icon once the resize background job has completed.
- `pnpm typecheck` passes if you edited `theme.ts` / constants.
