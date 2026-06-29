# Settings route — user account self-service (`/settings/*`)

The signed-in user manages their own account: profile (name, contact, photo,
password, read-only email), security (passkeys + recovery codes), and their own
bug reports. Theme + light/dark mode live in the **topbar** theme picker
(`@/components/ThemeSelector`), not here — the old `/settings/appearance` page is
removed and now renders a "moved" notice.

## Structure

- `layout.tsx` — server auth gate via `getCurrentUser()` (verifies the JWT, not
  just cookie presence; redirects to `/login?next=…`). Full-width single column.
  No `<main>` (the AppShell owns the page's `<main>` landmark).
- `_components/` — shared presentational primitives:
  - `SettingsSection.tsx` — card (heading + description + action slot + body).
  - `SettingsCrumb.tsx` — `Settings / <current>` breadcrumb.
  - `SettingsTabs.tsx` — horizontal section tabs (Profile / Security / Push /
    Bug reports / About) with a primary underline on the active tab; scrolls on
    mobile.
  - `SettingsHeader.tsx` — breadcrumb + title + subtitle + `SettingsTabs`; every
    page renders it at the top.
  - `Pill.tsx` — soft tinted status/label pill (tones neutral/info/success/
    warn/danger via `var(--color-*)`); lighter than a filled PrimeReact `Tag`.
  - `styles.ts` — `DARK_INPUT` className helper that forces the dark surface on
    PrimeReact inputs (lara-light hardcodes the input bg; applied via
    `className`/`inputClassName`, not global CSS).
- `profile/` — `page.tsx` + `profile-client.tsx` orchestrator + `_components/`:
  `ProfileNameForm`, `ProfileContactForm` (address/phone/birthDate, **wired**),
  `ProfilePasswordForm` + `PasswordChecklist`, `ProfilePhotoCard`,
  `ProfileEmailReadOnly`.
- `security/` — `security-client.tsx` + `_components/`: `PasskeyList`,
  `PasskeyRemoveDialog` (password re-auth + last-method warning; canonical
  `AppDialog` from `@/components/ui/AppDialog`),
  `RecoveryCodesSection` (copy / download / clipboard fallback).
- `push-notifications/` — `page.tsx` + `push-optin-card.tsx` (PUSH-005). Browser
  Web Push opt-in via `@/hooks/usePushSubscription` → `POST /api/push/subscribe`
  (key from `GET /api/push/vapid-public-key`). i18n namespace
  `dashboardPages.settings.pushNotifications.*`. Enable is online-only.
- `bug-reports/` — `user-bug-reports-client.tsx` (DataTable + Load-more(5) +
  detail `AppDialog`). i18n namespace is `bugReporter.history.*` (kept separate from
  `dashboardPages.settings.*` — do not merge silently).
- `appearance/page.tsx` — deprecated "moved" notice only.
- `about/` — rich platform "About" page. i18n namespace
  `dashboardPages.settings.about.*`.
  - `page.tsx` (RSC) fetches branding (`getSystemBranding`) and composes the
    sections with a staggered load animation.
  - `data.ts` — curated `TECH_STACK` + `CAPABILITIES` constants,
    `SUPPORTED_LOCALE_COUNT`, and the repo / changelog / releases URLs.
  - `team.ts` — editable team roster (`TEAM`) grouped Core / Dev / QA; the one
    file to edit to change the team.
  - `_components/` — `AboutHero`, `PlatformFacts`, `TechStack`, `Capabilities`,
    `TeamSection`, `TeamMemberCard`, `AboutLinks`, plus the client island
    `AboutVersionStatus.tsx` (live update-available check via
    `@/hooks/useVersionStatus`, with an up-to-date / update-available pill +
    reload action).
  - `_lib/` — dependency-free pure helpers (`formatBuildDate`, `initialsFor`)
    extracted from the components so they are unit-testable in isolation
    (co-located `*.test.ts`).

## Conventions

- Forms = **React Hook Form + Zod** (never raw `useState` for fields). PrimeReact
  components + Tailwind theme tokens (`var(--color-*)`), **no inline styles**, no
  hardcoded colors/strings.
- Strings via `useTranslations('dashboardPages.settings.*')` (and
  `bugReporter.history.*` for bug reports). Add to `messages/en.json` (+ `es.json`),
  then `pnpm i18n:sync`.
- Client → `@/lib/api/{user,passkey,client}` → Route Handlers (`withAuth`,
  CSRF `ga10_csrf` / `x-csrf-token`) → services → repositories. Never Prisma in a
  route; never `fetch('/api/…')` from an RSC.
- Mutations are online-only; controls disable offline via `@/hooks/useConnectivity` (`isOnline`).
- Imperative yes/no confirmations (remove photo, regenerate recovery codes) use
  PrimeReact `confirmDialog` with the **`settings-confirm` group** — the host
  `<ConfirmDialog group="settings-confirm" pt={{ root: { className: "g-confirm" } }} />`
  is mounted in `profile-client.tsx` / `security-client.tsx` (grouped so it does not
  collide with the bare default-group ConfirmDialog mounted app-wide). Form-style
  modals (e.g. `PasskeyRemoveDialog`, the bug-report detail) instead use the
  canonical `AppDialog`.

## Backend touchpoints

- `PATCH /api/user/profile` persists name + address/phone/birthDate
  (`updateProfileSchema`, `user-profile.service`). `user` columns
  `address/phone/birthDate` are exposed via `safeUserSelect`.
- `DELETE /api/auth/passkey/[id]` removes one passkey with current-password
  re-auth (`deletePasskeyForUser`). `GET /api/auth/passkey/list` also returns
  `hasRecoveryCodes` (last-method warning).
- `POST /api/user/preference` accepts `type ∈ {theme, language, mode}`; the
  topbar picker persists optimistically with rollback.

## Tests

`e2e/settings.spec.ts` (Playwright). Run live against the dev server on
**:3650** with `E2E_BASE_URL=http://localhost:3650` and the admin storageState.
