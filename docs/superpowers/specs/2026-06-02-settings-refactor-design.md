# Design — `/settings/*` user-settings refactor (hybrid spec, in-place)

**Date:** 2026-06-02 · **Branch:** `settings-refactor` (off `dev` @ 47f03e4) · **Owner:** Abel

Driven by the prototype + specs in `tmp/user_settings/`:
- `user_settings/docs/ESPEC-User-Settings.md` — prototype spec (UI/visual + behaviour source of truth).
- `2026-06-02-settings-ui-spec.md` — production audit spec (architecture/data/ACL source of truth).
- `user_settings/*.jsx` window-globals prototype + `styles.css` + screenshots.

Same hybrid-spec, multi-phase, in-place pattern as the offices and anonymizer refactors.

## The module ALREADY EXISTS — this is a refactor, not greenfield
- UI: `apps/web/src/app/(dashboard)/settings/{profile,security,appearance,bug-reports}/` — pages + `*-client.tsx`, all using inline `style={{}}` and raw `useState` forms.
- Bug detail is a modal inside `user-bug-reports-client.tsx`; list hardcodes `?limit=50`.
- Theme: `apps/web/src/lib/theme.ts` slugs `default|ocean|forest|sunset|custom`; topbar `components/ThemeSelector.tsx` (MiniPreview/CheckBadge) duplicated by `appearance/appearance-client.tsx`. Mode persisted to `localStorage['ga10-mode']` only; theme persisted via `POST /api/user/preference`.
- Avatar `components/UserAvatar/index.tsx` hardcodes `bg-blue-600`.
- Backend present: `GET/PATCH /api/user/profile`, photo POST/DELETE, `POST /api/auth/change-password`, passkey list/register/recovery-codes, `GET /api/user/bug-reports[/[id]]`, `POST /api/user/preference`. `user` model HAS `phone`/`address`/`birthDate`/`username` (nullable). **No single-passkey DELETE endpoint.**
- i18n: 7 locales (en,es,de,fr,it,pt,ar, default es), namespaces `dashboardPages.settings.*` + `bugReporter.history.*`; `[TODO] My bug reports` in de/fr/it/pt/ar at `dashboardPages.settings.navBugReports`. RTL wired in root layout.

## Locked decisions (confirmed by Abel, 2026-06-02)
- **Hybrid precedence:** prototype = UI/visual; production ui-spec = architecture/data/ACL.
- **In-place** at `/settings/*` + existing `/api/**`; keep AppShell.
- **Stack:** React 19 / Next 15 / next-intl (7 locales) / PrimeReact 10.8.5 / TanStack Query / RHF+Zod. (ESPEC's React18/react-i18next/Aura is prototype-only — ignored.)
- **Contact fields = EXPOSE & WIRE** (prototype): editable Address/Phone/Birth date with prototype validation; extend `updateProfileSchema` + `updateProfile` service to persist them.
- **Theme picker = KEEP prod themes** (`default/ocean/forest/sunset`, hide `custom`), **move into topbar**, delete `/settings/appearance`, dedupe MiniPreview/CheckBadge. No theme migration for users on `custom` (their stored value stays; picker just doesn't list it).
- **Mode = server-side** preference + optimistic rollback (new pref key, no migration if KV `user_configuration` allows it).
- **Bug detail = modal/Dialog** (prototype wide Dialog), not a route.
- **Passkey delete = ConfirmDialog + current-password prompt**; new `DELETE /api/auth/passkey/[id]`.
- **Scope = full in-place refactor + Playwright e2e in one PR.**
- Pagination = "Load more", page size **5** (prototype). Recovery codes: copy-all + download `.txt` + clipboard fallback, `xxxx-xxxx` hex, shown once. **Density skipped** (prototype-only). Auth gate uses a `getCurrentUser()` server helper (create if missing) replacing the cookie-only check.

## Conventions / gate (inherited)
- `.claude/rules`: server Controller→Service→Repository; Zod `.strict()` in `src/server/http/schemas/`; `withAuth` + `verifyCsrf` (cookie `zn45_csrf` / header `x-csrf-token`); RHF+Zod forms (no raw useState); next-intl `useTranslations`; logical CSS props for RTL (`ms-/me-/ps-/pe-`); no inline styles; no hardcoded strings/colors.
- **Gate = `pnpm --filter @ga10/web typecheck` zero NEW errors vs the branch baseline** (baseline TBD — dev is on zod 3.24.1 / @hookform/resolvers 3.9.1, the compatible combo).
- e2e Playwright (admin@ga10.local / Admin123!Admin); dev server port 3650 → set `E2E_BASE_URL=http://localhost:3650`.
- Migrations only with explicit OK before each `prisma migrate`.
- ⚠️ Do NOT fan out subagents that WRITE to the shared worktree (offices/anonymizer lost work to a subagent `git clean`). Parallelize read/verify only; integration writes happen in the main loop, commit per phase.

## Component inventory
Shared (settings `_components/`): `SettingsSection`, `SettingsCrumb`, `EmptyState` (reuse `components/EmptyState.tsx` if suitable), skeletons. Parameterize `UserAvatar` (theme primary instead of `bg-blue-600`).
- **Profile:** `ProfileNameForm`, `ProfileContactForm` (NEW, wired), `ProfilePasswordForm` (live checklist), `ProfilePhotoCard` (objectURL cleanup), `ProfileEmailReadOnly`.
- **Security:** `PasskeyList`, `PasskeyAddButton`, `PasskeyRemoveConfirm` (+ password prompt), `RecoveryCodesSection` (copy/download/fallback).
- **Topbar:** consolidate `TopbarThemePicker` (mode server-persist + optimistic rollback + PersistenceStatus), dedupe `MiniPreview`/`CheckBadge`.
- **Bug reports:** refined `UserBugReportsList` (Load more, size 5) + `UserBugReportDetail` Dialog.

## Phasing
1. **Shared primitives + style migration** — SettingsSection/Crumb/EmptyState/skeletons; parameterize UserAvatar; strip inline styles in layout/pages/SettingsNav. Gate: typecheck.
2. **Profile** — RHF+Zod NameForm, ContactForm (NEW + backend PATCH/service/schema for address/phone/birthDate), PasswordForm (live checklist), PhotoCard, read-only Email.
3. **Security** — PasskeyList + `DELETE /api/auth/passkey/[id]` (password re-auth) + last-method warning; RecoveryCodes (copy/download/fallback).
4. **Topbar appearance** — consolidate picker into topbar, server-side mode pref + optimistic rollback, dedupe primitives, delete appearance page (legacy → redirect/notice).
5. **Bug reports** — refined Dialog detail + Load-more (size 5) + states; namespace preserved.
6. **i18n + a11y + e2e** — fill `[TODO]` keys + new keys across 7 locales (`pnpm i18n:sync`), WCAG 2.2 AA pass, `e2e/settings.spec.ts`. Per-module AGENTS.md.

## Testing / acceptance
Per ui-spec §9 + ESPEC §4: name edit, contact save+validation, password (success+wrong-current+checklist), photo upload/remove (mime/size), passkey list/add/delete(+password)/last-method warning, recovery codes generate/copy/fallback, theme pick + mode toggle (persist across reload + offline rollback), bug list/load-more/detail/not-found. a11y: labels, focus-trap, aria-live, AA contrast, RTL.
