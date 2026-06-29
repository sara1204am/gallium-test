# Beneficiaries module

Staff-facing CRUD + 360° detail workspace for the people the program serves.

## Layout

```
beneficiaries/
├── page.tsx                       List page (DataBrowser via BeneficiaryListClient)
├── beneficiary-list-client.tsx    DataBrowser wiring (fetch, bulk, row actions) + owns the
│                                  programmatic create modal (opened via BENEFICIARY_CREATE_EVENT)
├── NewBeneficiaryButton.tsx       Header "Add" button — dispatches BENEFICIARY_CREATE_EVENT
├── _browser-schema.tsx            BENEFICIARY_COLUMNS / FILTERS (incl. display-only Tags)
├── new/ · [id]/edit/ · [id]/add-center/   Full-page form fallbacks (FormPageShell) for
│                                  hard-nav / deep-link / no-JS. Soft-nav uses programmatic
│                                  FormModalShell modals, NOT @modal routes (none exist here).
└── [id]/
    ├── page.tsx                   Detail orchestrator — 14 static tabs + dynamic per-center
    │                              (enrollment_<uuid>) tabs + notes overlay + edit/add-center modals
    ├── beneficiary-detail.css     Bespoke visuals (timeline line, note flash, placement tint)
    ├── BeneficiaryDetailHeader.tsx
    ├── tabs/                      Summary, People, Forms, Documents, Alerts, Reports, History,
    │                              Enrollments, Pathways, RequiredDocs, Hours, Donations, Outcomes,
    │                              Center (per-enrollment) + ChangeDetailsModal, FormFillModal,
    │                              history-utils (op meta / diff extraction / day bucket)
    ├── notes/                     useNotesController, NotesOverlay, StickyNote, NoteEditor, NotesTab, OfficeShareBar, note-colors
    └── forms/                     Forms-assignment management page
```

Shared leaves in `components/beneficiaries/` (TagChip, BeneficiaryAvatar, StatusBadge, tag-color,
BeneficiaryFormEngine, AddCenterForm, LogActivityDialog, beneficiary-form-schema, useBeneficiaryCatalogs).

## Backend (this module's slice)

- `beneficiary.tags String[]`, `beneficiary.profilePhotoDmsId`, `alert.entityModel/entityId`,
  and the `beneficiary_note` model — see migration `…_beneficiaries_redesign_notes_tags`.
- Notes: `beneficiary-note.{service,repository}.ts` + `/api/beneficiaries/[id]/notes/**`.
- Per-beneficiary alerts: `beneficiary-alert.service.ts` + `/api/beneficiaries/[id]/alerts`
  (reuses the alert pipeline; injects `entityModel='beneficiary'` server-side).
- `beneficiary_note` and `beneficiary_form_assignment` are in `AUDITED_MODELS` (prisma-audit.ts).
- History: `beneficiary-history.service.ts` + `/api/beneficiaries/[id]/history` UNIONs the
  beneficiary's `entity_audit_log` trail with its note/dms/alert/form-assignment sub-entities,
  office-scoped, cursor-paginated, with actor userId→name resolution.
- `prisma-audit.ts` now captures the prior row on update/delete (`diffJson.before`) so the
  timeline renders old→new diffs. Pre-existing rows have no `before` (old shown as `empty`).

## Rules

- Office-scope every read/write by resolving the **parent beneficiary** inside the caller's
  scope (`findBeneficiaryById({ officeIds })`) — a cross-tenant id returns 404, never 403.
- No inline styles in new code. The notes layer is the only exception: data-driven geometry
  (`x/y/w/h`) and palette colours are inline by necessity; everything else is Tailwind/tokens.
- All strings go through `useTranslations('beneficiaries.*')`.

## Decisions (2026-06-10 redesign)

Frontend-first + minimal backend; adapt to the production system (not a pixel-port of the
prototype); the detail page replaced the old portal-account tabs (portal management moved off
this page). Full context: memory `beneficiaries-redesign-decisions`.

## Documented follow-ups (not in this slice)

- Summary tab → render via `Ga10FormsRenderer` mode='view' against the seeded `beneficiary_base`.
- Tags → server-side array-containment filter on the list (column is display-only today).
- Notes `OfficeShareBar` → team avatar stack (needs a users-by-office endpoint).
- Profile photo → DMS upload in the form + presigned-URL avatar render.
- GDPR export + Reports engine (blocked on `feat/reports-development`).
- i18n → translate `beneficiaries.*` for fr/de/it/pt/ar (+ add `ca`); en is the current fallback.
