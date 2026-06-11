# consent — Consent / agreements module components

Self-contained components for the consent module, ported from the prototype's `screens-*`
/ `ai` / `editor` JSX onto the Gallium `.g-*` design system. Consumed by **both** the
staff admin routes `app/(dashboard)/admin/consent/*` (list, new wizard, `[id]` detail)
and the subject-facing `app/(dashboard)/consent/*` (`consent-client.tsx`). All strings use
i18n namespace `consent`.

## Critical files

- `ConsentDetailBody.tsx` — keystone for `/admin/consent/[id]`. Tabs Translations /
  Acceptances / Pending; version chain, bump, activate-guard, CSV export, inline AI.
  Calls `@/lib/api/consent`: `getConsentAgreement`, `listAcceptances`, `listPending`,
  `bumpAgreement`, `setConsentActive`, `upsertTranslation`, `deleteTranslation`,
  `setDefaultTranslation`, `exportAcceptancesCSV`.
- `ConsentWizard.tsx` — create wizard for `/admin/consent/new` (Details → Translation →
  Review). Calls `createConsentAgreement`, `upsertTranslation`, `setConsentActive`.
- `ConsentListClient.tsx` — agreement list for `/admin/consent` (Staff | Subjects tabs,
  stat tiles, filter bar, kebab actions). Calls `listConsentAgreements`, `bumpAgreement`,
  `setConsentActive`.
- `ConsentTranslationEditor.tsx` — contentEditable WYSIWYG editor (execCommand toolbar)
  with inline AI-assist hooks (`AiAction` / `AiContext` types).
- `AiDialog.tsx` — AI modal: Draft / Improve / Audit GDPR / Translate, each with
  idle→thinking→result phases. Calls `aiDraftAgreement`, `aiImproveContent`,
  `aiAuditContent`, `aiTranslateContent`.
- `ui.tsx` — the module's own `.g-*` UI kit: `Dialog`, `ConfirmDialog`, `useConfirm`,
  `Toaster`/`useToasts`, `Menu`, `Steps`, `Segmented`, `Switch`, `StatusTag`,
  `VersionChain`, `Prose`, etc. Imports `consent.css`.
- `lib.ts` — shared helpers: `CONSENT_LANGS` catalog + `langInfo`/`langOptions`,
  `fmtDate`/`fmtDateTime`, `htmlWordCount`/`htmlTextLength`, `bumpVersionId`, and
  `sanitizeConsentHtml` (DOMPurify allow-list).
- `consent.css` — module-scoped `.g-*` styles.
- `ConsentDetailBody.test.tsx` — co-located test.

## Notes

- This module ships its **own** `Dialog`/`ConfirmDialog`/`Toaster` in `ui.tsx`; it does
  NOT use `@/components/ui/AppDialog`. Stay consistent within the module.
- HTML from the editor/AI must pass through `sanitizeConsentHtml` before render.
