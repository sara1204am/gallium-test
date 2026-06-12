# ForbiddenView — 403 access-denied view

Single component `index.tsx` exporting `ForbiddenView({ title?, message?, actionLabel?,
onAction? })`. Full-page "access denied" view (lock icon + copy + action button) for 403
scenarios where the user IS authenticated but lacks permission. (401 / expired sessions are
handled separately by the QueryProvider's global redirect to `/login`.)

Defaults are Spanish ("Sin acceso" / "Ir al inicio"); default action is
`router.replace('/')`.

No current importers in the app (rendered ad-hoc where a route detects a forbidden state,
e.g. `if (isForbidden) return <ForbiddenView />;`). Trivial presentational primitive — no
data fetching, no state.

## Critical files

- `index.tsx` — the whole component.
