# Validations module (`/validations`)

Global queue of form responses awaiting approval (sub-project C, forms workflow).
Lists every `beneficiary_form_assignment` in `pending_approval` state that the current
user is eligible to approve (their role ∩ the form's `approverRoles`, within their office
scope), with inline approve / reject.

## Structure

```
validations/
├── AGENTS.md             (this file)
├── page.tsx              # RSC shell (getTranslations)
└── validations-client.tsx # 'use client' — queue list + approve/reject actions
```

## Conventions

- **i18n:** namespace `validations.*`. All strings via next-intl; keys exist in all 7
  locales (real en/es; fr/de/it/pt/ar carry `[TODO]` English stubs).
- **Client data:** API fns from `@/lib/api/beneficiary-detail`
  (`listPendingValidations`, `approveFormAssignment`, `rejectFormAssignment`). Never raw
  `fetch()`, never import `@/server/*` / `@prisma/client` in a client file.
- **Server:** list = GET `src/app/api/forms/pending-validation/route.ts` (`withAuth`, Zod
  query schema `pendingValidationQuerySchema`); approve/reject =
  `src/app/api/beneficiaries/[id]/forms/[assignmentId]/{approve,reject}/route.ts`
  (`withAuth` `csrf:true` + Zod `.strict()`). All go through `beneficiary-form.service.ts`,
  which re-derives the beneficiary from the assignment and re-checks `form:beneficiary:*`
  + `assertBeneficiaryAccess` (no IDOR — the URL id is never trusted). Approval triggers the
  non-fatal `outcome-extraction.service.ts` hook.

## Rules to follow

`.claude/rules/server-layer.md`, `.claude/rules/react-patterns.md`,
`.claude/rules/auth-acl.md`, `.claude/rules/i18n.md`.

## Open questions / future work

- fr/de/it/pt/ar translations are `[TODO]` stubs.
