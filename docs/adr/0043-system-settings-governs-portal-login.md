# ADR-0043: System Settings Governs Portal Login

**Date:** 2026-06-10
**Status:** Accepted
**Branch:** feat/system-settings-governs-portal

## Context

The admin `/admin/system-settings/login` tab previously only governed the staff login screen (`/login`). The beneficiary portal login (`/portal/login`) had its brand panel (gradient, images, copy, logo) hardcoded in `PortalAuthLayout.tsx` and was not configurable via the admin UI.

We need a single admin surface to control both login experiences.

## Decisions

### Portal login governed by `system_setting` table

**Rationale:** Reusing the existing `system_setting` key/value store avoids a new database table. The `portal_*` keys (`portal_layout`, `portal_brand_gradient_from`, `portal_brand_gradient_to`, `portal_brand_image`, `portal_brand_overlay_text`, `portal_show_signup`) store portal-specific config. Staff login keys (`login_show_forgot`, `login_show_remember`) are reused for portal (same boolean toggles, no duplication).

### Portal config extends `PortalDto` served by `getSystemPortalConfig`

**Rationale:** `getSystemPortalConfig` is called by the portal login page (RSC, server-side) to pre-render the correct layout and brand panel. The DTO includes both `imageKeys` (for upload tracking) and `imageUrls` (resolved CDN URLs for immediate rendering) to avoid an extra storage round-trip on every page render.

### `showPasskey` hidden from portal sub-tab

**Rationale:** Passkeys are a staff-only credential (WebAuthn Relying Party registration requires a domain-bound challenge). The portal sub-tab in the admin UI intentionally omits the `showPasskey` toggle.

### Portal uses `accessPages.brandPanel.*` i18n keys for copy

**Rationale:** These keys already exist and contain the brand panel headline, sub-text, and stat rows. Reusing them avoids translation duplication and ensures portal and staff auth screens share the same brand narrative.

### Portal logo from `branding.logoH` with monogram "G" fallback

**Rationale:** `branding.logoH` is the horizontal platform logo uploaded via the Branding tab. If not set, a monogram "G" renders as a placeholder. This is consistent with how `CenteredCardLayout` handles logo display.

### Portal `showSignup` default `false`

**Rationale:** Self-registration may not be desired for all deployments. The admin explicitly opts in.

### Two layouts: `split-card` (default) and `centered-card`

**Rationale:** `split-card` shows the brand panel on the left with a form on the right (the original prototype). `centered-card` collapses to a single centered card — simpler for deployments that don't need the brand panel.

### Image carousel for portal brand panel

**Rationale:** The admin can upload up to 6 images. When more than 1 image is configured, the `AuthAside` component cycles through them every 5 seconds using a `'use client'` `useEffect` interval. This is purely client-side animation; the server renders the first image.

### `SplitCardLayout` accepts optional `asideProps`

**Rationale:** This keeps the `centered-card` layout working without an aside — `AuthAside` only renders when `asideProps` is provided (i.e., when `portalLayout === 'split-card'`). No prop drilling through `CenteredCardLayout`.

## Consequences

- Portal login page is now `async` RSC that calls `getSystemPortalConfig` + `getSystemBranding`.
- `PortalAuthLayout.tsx` `AuthAside` is now a `'use client'` component (requires carousel state).
- The `PortalSection` form in the admin UI exposes `layout`, `gradientFrom`, `gradientTo`, `imageUrls`, `overlayText`, `showSignup` — all persisted via `putPortal`.
- `showForgot` and `showRemember` are portal constants (always shown), controlled by the single admin toggle that mirrors the staff `showForgot` / `showRemember` keys.
- No WebSocket invalidation needed — RSC reads settings on every request (`dynamic = 'force-dynamic'`).
- No Dexie/offline changes.

## Key Files

- `apps/web/src/server/services/system-settings.service.ts` — `PortalDto`, `getSystemPortalConfig`, `putPortal`
- `apps/web/src/server/http/schemas/system-settings.ts` — `portalUpdateSchema`
- `apps/web/src/app/api/admin/system-settings/[section]/route.ts` — `portal` case
- `apps/web/src/app/(dashboard)/admin/system-settings/login/_portal-section.tsx` — portal admin form
- `apps/web/src/components/portal/PortalAuthLayout.tsx` — `AuthAside` with carousel + configurable props
- `apps/web/src/app/(portal)/portal/(auth)/login/page.tsx` — async RSC
- `apps/web/src/app/(portal)/portal/(auth)/login/login-form.tsx` — `LoginFormProps` accepting portal config
- `apps/web/prisma/migrations/*_portal_login_defaults/migration.sql` — default rows
