# offices — Office module components

Reusable form + presentational components for the offices admin module. Consumed by
`app/(dashboard)/admin/offices/*` (list/tree, detail, new). CREATE uses the `@modal`
interceptor (`@modal/(.)admin/offices/new`) + a full-page fallback. EDIT has no route:
it's the controlled `OfficeEditDialog` (state-driven `AppDialog` + dirty-guard) opened
from the tree client and the detail page. Chrome-agnostic: the
form renders only its body, so the same component serves both the modal and the
full-page fallback.

## Critical files

- `OfficeForm.tsx` — the keystone. Create/edit form body, 3 tabs (Identity / Location /
  Contact) with per-tab error dots. Owns RHF + Zod + the TanStack Query mutation. Calls
  `@/lib/api/office`: `createOffice` / `updateOffice` / `getOffice` / `listOffices`
  (parent picker) plus the AI helpers `fillOfficeGps` and `standardizeOfficeAddress`.
  Invalidates `['office-tree']` / `['office', id]` on success. Exposes `onDirtyChange`
  for the host modal's dirty-guard. i18n `offices.form`.
- `OfficeStats.tsx` — detail-page stats card. Fetches `getOfficeStats` (beneficiary +
  document counts, AI budget bar). i18n `dashboardPages.offices`.
- `OfficeRelations.tsx` — detail-page tabbed "Relaciones" section (users / contacts /
  documents / beneficiaries), one lazy cursor-paginated table per tab via
  `getOfficeRelations`; shares the `['office-stats', id]` count query with `OfficeStats`.
  Controlled `active` tab so the stats cards can deep-link into a tab.
- `IconPicker.tsx` — emoji icon picker used by `OfficeForm`. i18n
  `dashboardPages.offices.iconPicker`.
- `HoursEditor.tsx` — structured operating-hours editor (form). i18n
  `dashboardPages.offices.hours`.
- `HoursDisplay.tsx` — read-only operating-hours table (detail).
- `badges.tsx` — shared `TypeBadge` / `CodeBadge` etc. presentational pills.
- `office-types.ts` — plain TS (no JSX/Prisma, server-safe): `OFFICE_TYPE_LABELS` /
  `OFFICE_TYPE_OPTIONS`, `TYPE_COLORS`, and the `getOfficePath` ancestor-path helper.
- `SkeletonRows.tsx` — animated tree-row loading skeleton.
- `OfficeEditDialog.tsx` — controlled (state-driven) edit modal: `AppDialog` + `OfficeForm`
  + a re-implemented dirty-guard (mirrors `RouteModal`). Opened by passing a non-null
  `officeId`; replaces the removed `/[id]/edit` route. Hosted by the tree client + detail page.
- `*.test.ts(x)` — co-located unit tests (`office-types`, `OfficeForm`).

## Notes

- `OfficeForm` renders only its body (chrome-agnostic); CREATE chrome comes from the
  route/interceptor, EDIT chrome from `OfficeEditDialog` (the only `AppDialog` host here).
- AI buttons are always shown; the server enforces ai/write perms (a 403 surfaces as an
  error toast). Keep that contract.
