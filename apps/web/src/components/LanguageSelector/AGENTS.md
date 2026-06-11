# LanguageSelector — language picker

Single component `index.tsx` exporting `LanguageSelector()`. Compact globe-icon dropdown
that switches the UI language. Works on both authenticated and unauthenticated pages.
Consumed by `components/AppShell/index.tsx` (dashboard topbar), `components/auth/AuthShell.tsx`,
`app/_auth/AuthScreen.tsx`, and `components/form-engine/dashboard/ProjectCard.tsx`. Strings
use i18n namespace `navigation`.

## Behavior

On select: (1) sets the `ga10_locale` cookie via the `setLocaleCookie` Server Action
(`@/lib/actions/locale`) — required for SSR locale resolution; (2) best-effort
`setPreference('language', code)` (`@/lib/api/user`), ignored when unauthenticated;
(3) `router.refresh()` to re-render the RSC tree (updates `<html lang>` / `dir`).

Languages are the in-file `LANGUAGES` const (es, en, fr, pt, de, it, ar). Renders each with
the `Flag` component (`@/components/Flag`); `ar` is marked `dir="rtl"`.

## Critical files

- `index.tsx` — the whole component + `LANGUAGES` catalogue.
