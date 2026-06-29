# beneficiaries — Beneficiary module components

Reusable form-engine wrapper, catalog hook and presentational helpers for the
beneficiaries module. Consumed across `app/(dashboard)/beneficiaries/*` — the list
(`_browser-schema.tsx`, `beneficiary-list-client.tsx`), detail header + `tabs/SummaryTab`,
`new`/`[id]/edit` pages, and the `@modal/(.)beneficiaries/new` / `.../[id]/edit`
interceptors.

## Critical files

- `BeneficiaryFormEngine.tsx` — the keystone. Create/edit body rendered by the Form Engine
  (`Ga10Form` from `@/components/forms`) against the in-code `beneficiary_base`
  schema. Chrome-agnostic (static footer via `formId`; `onDirtyChange`/`onSavingChange`
  for the host modal). Calls `@/lib/api/beneficiary` `createBeneficiary` /
  `updateBeneficiary` / `getBeneficiary`, plus `listOffices` (`@/lib/api/office`) and
  `getDownload` (`@/lib/api/dms`, DMS photo).
  Maps field values 1:1 to the API (no `form_response`). i18n `beneficiaries.form`.
- `beneficiary-form-schema.ts` — `BENEFICIARY_FORM_FIELDS: FormField[]`. Field `name`s
  match the `beneficiary` columns. Kept in sync with the seeded `beneficiary_base`
  form_definition (`prisma/seed.ts`) — this code copy is what renders at runtime.
- `useBeneficiaryCatalogs.ts` — loads the form's catalogs once (TanStack Query, shared
  cache) via `listCatalogs`/`listItems` for codes GENDER, GRADE_LEVEL, CITY,
  MARITAL_STATUS, EDUCATION_LEVEL, COUNTRY. Returns locale-aware `options` + a
  code→label `labelOf` resolver. Used by the form, the list table and the detail summary.
- `AddCenterForm.tsx` — chrome-agnostic body for the "Add Center" enrollment picker (RHF +
  Zod). Picks a center from those open to the beneficiary's office (excluding existing
  enrollments), optional reason/recommended-by/notes; calls `enroll` (`@/lib/api/beneficiary-case`)
  and on success `router.replace`s to `/beneficiaries/<id>?tab=enrollment_<newId>` (the host
  `onDone` is NOT called on success). Used by the `add-center` route + `@modal` interceptor.
- `LogActivityDialog.tsx` — shared dialog for logging an activity event (direct/indirect,
  specialists, hours, delivery mode, optional group/batch mode via `logActivityBatch`). Pulls
  centers/activities from `@/lib/api/beneficiary-case` + `@/lib/api/docs-hours` and workers
  from `@/lib/api/staff`; `logActivityBatch`/`logActivityEvent` + the non-blocking
  find-similar duplicate advisory come from `@/lib/api/docs-hours`. Reused across detail +
  enrollment surfaces.
- `BeneficiaryAvatar.tsx` — hashed-colour initials avatar (or photo when a presigned url
  is given); size-scaled radius for the large header.
- `StatusBadge.tsx` — active / inactive / deleted pill, shared by list + detail.
- `TagChip.tsx` / `tag-color.ts` — tag pill + deterministic hash→colour heuristic
  (`getTagColor`), so the same label always renders the same colour.
- `*.test.ts` — co-located test (`beneficiary-form-schema`).

## Notes

- This module is purely presentational/form helpers — no `AppDialog` here; modal chrome
  comes from the route interceptors, and rich detail tabs/notes live under the route, not
  in this directory.
- When the `beneficiary` columns change, update both `beneficiary-form-schema.ts` and the
  seed in lockstep.
