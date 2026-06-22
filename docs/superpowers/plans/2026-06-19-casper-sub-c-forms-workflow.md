# Casper Sub-project C — Forms-on-case approval workflow Implementation Plan

> REQUIRED SUB-SKILL: superpowers:subagent-driven-development. Steps use `- [ ]`.

**Goal:** Add a Draft→PendingApproval→Approved/Rejected approval workflow to beneficiary forms, with role+office-scoped approvers and a global validations queue.

**Spec:** `docs/superpowers/specs/2026-06-19-casper-sub-c-forms-workflow-design.md`. **Branch:** feat/casper-review. **Stack:** Next.js, Prisma, Zod, Vitest, next-intl, PrimeReact. **Restart `next dev` after Task 1's migration** (memory `dev-server-restart-after-migration`). Login superadmin@ga10.com/sample, :3650.

---

### Task 1: Migration + seed (schema for approval workflow)
**Files:** `apps/web/prisma/schema.prisma`; generated migration; `apps/web/prisma/seed-*.ts` (mark a demo form approvalRequired).
- [ ] Add to `form_definition`: `approvalRequired Boolean @default(false) @map("approval_required")`, `approverRoles Json? @map("approver_roles")`.
- [ ] Add to `beneficiary_form_assignment`: `formStatus String? @map("form_status") @db.VarChar(30)`, `approvalRequired Boolean @default(false) @map("approval_required")`, `approverRoles Json? @map("approver_roles")`, `approvedBy String? @map("approved_by") @db.VarChar(50)`, `approvedAt DateTime? @map("approved_at") @db.Timestamp(0)`, `rejectionReason String? @map("rejection_reason") @db.Text`. Add relation `approver user? @relation("FormApprovers", fields:[approvedBy], references:[id], onDelete:SetNull)` + the back-relation `formsApproved beneficiary_form_assignment[] @relation("FormApprovers")` on `user`. Index `@@index([formStatus])`.
- [ ] `form_response.status` stays VarChar(20) — no schema change (values are app-level: draft|pending_approval|approved|rejected|submitted).
- [ ] `pnpm --filter @ga10/web prisma migrate dev --name casper_sub_c_forms_approval`; review SQL (only ADD COLUMN/INDEX/FK SET NULL, no DROP).
- [ ] Seed: in the form-definition seed, set one demo form `approvalRequired=true`, `approverRoles=['supervisor']` (use a role that the seeded superadmin holds OR that a seeded user holds — verify the role name exists; superadmin should pass via admin). Run seed; smoke-verify the columns.
- [ ] Commit `feat(casper-c): schema + seed for form approval workflow`. **Then restart the dev server.**

### Task 2: Backend — approval services + endpoints (TDD)
**Files:** extend `src/server/services/beneficiary-form.service.ts`; create `src/server/services/form-approval.service.ts` (or extend); `src/server/http/schemas/` (zod); routes under `src/app/api/beneficiaries/[id]/forms/[assignmentId]/{draft,submit,approve,reject}/route.ts` + `src/app/api/forms/pending-validation/route.ts`; client `src/lib/api/beneficiary-form*.ts`; tests.
- [ ] `assignForm` denormalizes `approvalRequired`/`approverRoles` from the form_definition onto the new assignment.
- [ ] `canApproveAssignment(ctx, assignment)` shared helper: `enforce(roles,'beneficiary:*','write')` AND `roles ∩ assignment.approverRoles ≠ ∅` AND beneficiary office ∈ resolveOfficeScope (undefined=admin). Returns boolean.
- [ ] `saveDraft(ctx, assignmentId, values)`: assertBeneficiaryAccess write; upsert one form_response (recordModel='beneficiary_form_assignment', recordId=assignmentId, status='draft', values); set assignment.formStatus='draft'.
- [ ] `submitForm(ctx, assignmentId, values)`: upsert response status; if assignment.approvalRequired → formStatus='pending_approval' (response 'pending_approval'); else formStatus='approved' + assignment.status='completed' + completedAt (response 'approved'). Wrap in $transaction.
- [ ] `approveForm(ctx, assignmentId, comment?)`: require canApproveAssignment + formStatus==='pending_approval'; set formStatus='approved', approvedBy=ctx.user.id, approvedAt, status='completed'. `rejectForm(ctx, assignmentId, reason)`: require canApprove + pending; set formStatus='rejected', rejectionReason.
- [ ] `listPendingValidation(ctx, {limit?})`: assignments where formStatus='pending_approval' AND canApprove (filter by the caller's roles∩approverRoles + office scope — do it in the query where possible (office scope on beneficiary.officeId IN scope) then filter roles∩approverRoles in code); hydrate beneficiary {id,firstName,lastName,caseCode}, formName, submittedAt, submittedBy. Returns rows + each with implicit canApprove=true.
- [ ] Zod schemas (draft/submit bodies = `{ values: record }`; approve = `{ comment? }`; reject = `{ reason }`). Routes mirror existing nested form routes (withAuth). The pending-validation route enforces auth + returns `{ rows }`.
- [ ] Client helpers: `saveFormDraft`, `submitForm`, `approveForm`, `rejectForm`, `listPendingValidations` in the beneficiary-form client api.
- [ ] Tests (vitest): canApproveAssignment (role∩approverRoles + office), submitForm pending-vs-approved branch, approve/reject gating (rejects non-eligible), listPendingValidation filters by eligibility. Mock prisma + acl + office-scope + beneficiary-access.
- [ ] typecheck 0; tests pass. Commit `feat(casper-c): form approval services + endpoints (draft/submit/approve/reject/pending) + tests`.

### Task 3: UI — FormsTab + FormFillModal approval
**Files:** `src/app/(dashboard)/beneficiaries/[id]/tabs/FormsTab.tsx`, `tabs/FormFillModal.tsx`; client api; messages.
- [ ] FormsTab: render a `formStatus` badge (Draft / Pending approval / Approved / Rejected) per row; for approved show approver + date; for rejected show the reason. If the row `canApprove` and formStatus='pending_approval', show **Approve** + **Reject** buttons (Reject opens a small reason prompt) → call approveForm/rejectForm → reload. (The list rows need `formStatus`, `approvedBy`/name, `approvedAt`, `rejectionReason`, `canApprove` — extend `listBeneficiaryForms`/AssignmentRow accordingly in Task 2's service + client.)
- [ ] FormFillModal: add **Save draft** (→ saveFormDraft) alongside **Submit** (→ submitForm). After submit: if approvalRequired, toast "Sent for validation"; if rejected previously, allow editing + re-submit. Approved → render read-only.
- [ ] i18n keys (en+es): statuses, Save draft, Submit, Approve, Reject, reason prompt, "sent for validation", approver/date labels.
- [ ] typecheck 0. Commit `feat(casper-c): FormsTab + FormFillModal approval UI (draft/submit/approve/reject + status badges)`.

### Task 4: Global Validations queue page + nav
**Files:** `src/app/(dashboard)/validations/page.tsx` (+ client); `src/components/AppShell/nav-config.ts`; messages.
- [ ] `/validations` page: table of `listPendingValidations()` (beneficiary link, form name, submitted date, submitter) + Approve/Reject (with reason) per row → refetch. Empty state. Mirror the `/log-hours` page pattern.
- [ ] Nav: add Operations → "Validations" link (`pi pi-check-square`, key `items.validations`); i18n en+es.
- [ ] typecheck 0. Commit `feat(casper-c): global /validations queue + nav entry`.

### Task 5: Verification gate (Playwright)
- [ ] typecheck 0 + all C unit tests pass + full `vitest run src/server` green.
- [ ] Playwright (login superadmin/sample, :3650; restart server first): assign the demo approval-required form to a beneficiary → fill + **Save draft** (status Draft) → **Submit** (status Pending approval) → open `/validations` (or the FormsTab Approve action) → **Approve** → status Approved + approver/date shown; also test **Reject** with a reason on a second submit → status Rejected + reason → re-submit. Capture screenshots. Clean up test data.

## Self-review notes
- Spec coverage: schema+seed (T1), services+endpoints+eligibility (T2), FormsTab/FormFillModal (T3), global queue+nav (T4), verify (T5).
- Risks: (a) the seeded role for approverRoles must match a real role a test user holds — verify in T1; (b) form_response upsert-per-assignment (don't accumulate drafts); (c) canApprove office rule = beneficiary office ∈ caller scope (parent-office supervisors covered via descendants); (d) keep existing assignment `status` working (set 'completed' on approve/auto-approve).
- Deferred (D/E): Outcomes extraction from approved forms; dashboard KPI widget; cross-service Final visibility.
