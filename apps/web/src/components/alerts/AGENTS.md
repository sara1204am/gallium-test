# alerts — Alert module components

Reusable form, detail and recipient-picker components for the alerts admin module,
ported 1:1 from the prototype's `.g-*` markup. Consumed by
`app/(dashboard)/admin/alerts/*` (list, new) and the `@modal/(.)admin/alerts/new`
interceptor. Form/detail bodies are chrome-agnostic; modal chrome lives in the route's
`modals.tsx`. All strings use i18n namespace `adminPages.alerts`.

## Critical files

- `AlertForm.tsx` — the keystone. Create/edit body with template picker (create only),
  validation, live Type/Priority preview, `RecipientPicker`, schedule, and a dirty guard
  (`onDirtyChange`). Calls `@/lib/api/alert`: `createAlert` / `editAlert` /
  `listAlertTemplates`, and `sendAlert` (on create when "send" is chosen with no
  schedule). Uses plain `useState` form state (not RHF) — keep that pattern.
- `AlertDetailBody.tsx` — read-only detail (meta grid, recipient chips, message box,
  read-receipts table + progress). Fetches via `getAlert`; resolves recipient ids to
  names with `listRoles` / `listOffices` / `listAdminUsers`. Action buttons live in the
  chrome, not here.
- `RecipientPicker.tsx` — multi-select for users / roles / offices / all, with grouped,
  debounced search and broadcast lock. Sources: `listAdminUsers` (search), `listRoles`
  (preloaded), `listOffices` (search). Dropdown is rendered via `createPortal`.
- `primitives.tsx` — shared formatting helpers + UI primitives (`PriorityPill`,
  `TypeTag`, `StatusTag`, `Avatar`, `fmtDateTime`, `fullName`, `recipientSummary`,
  `toLocalInput`).
- `Icon.tsx` — bespoke stroke-glyph icon set ported from the prototype.
- `prefill.ts` — `alertInitialFromParams`: builds `AlertForm` initial data from the AI
  assistant's `/admin/alerts/new?...` query-param deep-link (repeatable `recipients`).
- `to-form-initial-data.tsx` — maps an `AlertRow` (`{recipientType, recipientId}`) to the
  form's recipient shape (`{type, id}`).
- `*.test.ts(x)` — co-located tests (`AlertForm`, `AlertDetailBody`, `prefill`).

## Notes

- No `AppDialog` imported here; the route's `modals.tsx` wraps these bodies in a
  `Modal`/`ConfirmDialog` shim over `@/components/ui/AppDialog`.
