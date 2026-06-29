# AGENTS.md — apps/web/src/app/(portal)

Beneficiary Portal v2 route group. All portal pages (auth screens and app modules) live here under the `/portal` path prefix.

## Route group structure

Under `portal/` the routes are split into two path-less route groups: `(auth)/`
(unauthenticated screens, no shell) and `(app)/` (authenticated app, wrapped in
`<PortalShell>`). Both still resolve to URLs under the `/portal` prefix.

- `(portal)/layout.tsx` — root layout: wraps every route in `<PortalRoot>` (stamps `.portal-root` + `data-portal-mode`). Inlines `PORTAL_MODE_INIT` to avoid FOUC. No auth check here.
- `(portal)/portal/(app)/layout.tsx` — **authenticated** layout: verifies the access-token cookie, redirects to `/portal/login` if missing/invalid, redirects to `/portal/onboarding` if `onboardingCompletedAt` is null. Renders `<PortalShell>` for all app routes; for `/portal/onboarding` only `<QueryProvider>` is rendered (full-screen wizard).
- `(portal)/portal/(auth)/` — the unauthenticated auth screens; no layout/shell of their own.

### Auth routes (no PortalShell)

| Path | Purpose |
|---|---|
| `/portal/login` | Username/email + password login (governed by `/admin/system-settings/login` Portal sub-tab) |
| `/portal/signup` | Self-registration |
| `/portal/signup/check-email` | Post-signup "check your email" screen |
| `/portal/signup-invited` | Accept staff invitation + set password |
| `/portal/verify-email` | Email verification via token |
| `/portal/forgot-password` | Request password-reset email |
| `/portal/reset-password` | Set new password via reset token |
| `/portal/verify` | Legacy v1 magic-link/OTP verify (keep-alive during cut-over) |

### App routes (rendered inside PortalShell)

| Path | Purpose |
|---|---|
| `/portal` | Dashboard |
| `/portal/forms` | Form submissions list + fill modal |
| `/portal/documents` | Document list + upload modal + drawer |
| `/portal/library` | Library items + favorites |
| `/portal/calendar` | Upcoming appointments |
| `/portal/certificates` | Issued certificates |
| `/portal/help` | FAQ accordion + support tickets |
| `/portal/notifications` | Notification inbox |
| `/portal/profile` | Edit personal/contact/address info |
| `/portal/security` | Active sessions + change password |
| `/portal/settings` | Appearance + notification preferences |
| `/portal/onboarding` | Blocking onboarding wizard (no shell) |

## Two-layer auth

1. **JWT cookie layer** (`portal/(app)/layout.tsx`): Server Component reads the portal access cookie (`PORTAL_COOKIE_NAMES.access`), calls `verifyPortalAccessToken` (validates `aud: "portal"`), extracts `beneficiaryId`. Missing or expired token → redirect to `/portal/login`.
2. **Onboarding gate**: After token verification, queries `beneficiary.onboardingCompletedAt`. Null → redirect to `/portal/onboarding`. The gate is skipped when the path already includes `/portal/onboarding`.

Staff tokens (`aud: "staff"`) cannot pass the portal JWT verification; portal tokens cannot pass the staff `withAuth` wrapper — the cross-token guard is symmetric.

## Adding a new portal module

1. Create `(portal)/portal/(app)/<module>/page.tsx` — Server Component that passes initial data as props (an auth screen goes under `(auth)/` instead).
2. Create `(portal)/portal/(app)/<module>/components/` for co-located components.
3. Add a nav entry to `NAV_LINKS` in `src/components/portal/PortalShell.tsx` if it should appear in the header.
4. Add the corresponding API route(s) under `src/app/api/portal/<module>/route.ts` (see `src/app/api/portal/AGENTS.md`).
5. Add a service at `src/server/services/portal-<module>.service.ts`.
6. All user-visible strings must use `useTranslations()` from next-intl. Add keys to `messages/*.json` (all 7 locales).

## Key constraints

- **`beneficiaryId` from JWT only** — never from URL params, query strings, or request body. Use `claims.beneficiaryId` from `withPortalAuth`.
- **Portal CSS vars only** — use `var(--primary)`, `var(--fg-*)`, `var(--bg-*)`, `var(--border)`, etc. Never use `--g-*` (staff theme tokens).
- **No PrimeReact** — portal UI uses the thin primitive kit at `src/components/portal/ui/`. No PrimeReact components inside `(portal)`.
- **Server Components by default** — add `'use client'` only when state, effects, or browser APIs are needed.
- **Mutations require CSRF** — `withPortalAuth` enforces double-submit CSRF for all POST/PUT/PATCH/DELETE. Clients must echo `X-CSRF-Token: <portal_csrf cookie value>`.
