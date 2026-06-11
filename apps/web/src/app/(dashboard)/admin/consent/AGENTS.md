# Consent module (`/admin/consent`)

Manage **consent agreements** (GDPR / data-processing terms) for two audiences —
`subject` (beneficiaries) and `staff` (users): author versioned multilingual content,
activate/bump versions, record + export acceptances, and track who still has to accept.
Includes AI assists (draft / improve / GDPR audit / translate). The route is thin — the
real client lives in `src/components/consent/` (cross-feature, also used by user-facing accept flow).

## Structure

```
consent/
├── page.tsx          # RSC list shell (fullWidthPage, breadcrumb, "New agreement") + <ConsentListClient/>
├── new/page.tsx      # RSC shell + <ConsentWizard initialAudience={subject|staff}/> (from ?audience=)
└── [id]/page.tsx     # RSC shell + <ConsentDetailBody id={id}/>

src/components/consent/   (the actual implementation)
├── ConsentListClient.tsx       # agreements table + own ConfirmDialog (from ./ui)
├── ConsentWizard.tsx           # create flow
├── ConsentDetailBody.tsx       # detail: versions, translations, acceptances, pending list, export
├── ConsentTranslationEditor.tsx# per-locale content editor
├── AiDialog.tsx                # Draft · Improve · Audit GDPR · Translate (uses local <Dialog>)
├── ui.tsx                      # local Dialog/ConfirmDialog/Icon/Prose primitives
├── lib.ts                      # client helpers
└── consent.css
```

## Conventions

- **i18n:** `useTranslations('consent')` (`metaTitle`/`title`/`subtitle`/`breadcrumb`/`actions.*`/
  `wizard.*`). Not under `adminPages`.
- **Modals:** consent uses its OWN local `Dialog` / `ConfirmDialog` from `components/consent/ui.tsx`
  (ported design primitives), NOT the shared `AppDialog`. Don't swap without checking the css.
- **Data:** client fns in `@/lib/api/consent` (`ConsentAgreement`, `ConsentAcceptance`,
  `ConsentTranslation`, `ConsentAudience`, `SubjectType`). Endpoints under `app/api/admin/consent/*`
  (CRUD, `setActive`, `bump`, translations, acceptances, CSV export, pending) + `app/api/admin/consent/ai/*`
  for the AI actions, and `app/api/user/consent/*` for the subject/staff accept side.
- **Server:** `consent.service.ts` (Casbin `consent:*` read/write) + `consent-ai.service.ts` +
  `sync-consent.service.ts` → `consent.repository.ts`. AI goes through the standard `server/ai` providers.
- **DB:** `consent_agreement`, `consent_translation`, `consent_acceptance`
  (`apps/web/prisma/schema.prisma`). Acceptances reference `user` / `beneficiary`.

## Notes

- Layout uses `fullWidthPage` + `.g-*` gallium chrome classes (breadcrumb/page-head/divider/btn).
- Audience is `subject | staff`; subject acceptances are per-beneficiary, staff per-user.
