# Casper → gallium · Sub-project C: Forms-on-case approval workflow

**Date:** 2026-06-19
**Branch:** `feat/casper-review`
**Predecessors:** A+B done (`docs/superpowers/specs/2026-06-18-casper-ux-gestion-casos-design.md`). Migration roadmap in memory `legacy-casper-migration-decisions`.

## Context
Legacy Casper forms have a supervisor-approval lifecycle: **Draft → PendingApproval → Final**, driven by `approvalRequired` + `approverRoles` on the template; eligible approvers (role ∩ approverRoles ∩ office-subtree) approve to Final; a "Forms pending validation" count surfaces the queue; only Final forms feed Outcomes (sub-project D). gallium today has `form_definition` (Ga10Forms schema), `form_response` (filled data, status="submitted"), and `beneficiary_form_assignment` (assign form_definition → beneficiary; status pending/completed) with a Forms tab (assign + fill via FormFillModal) — but **no approval workflow**. Sub-project C adds it.

## Convention
Functional parity, native gallium. Reuse: Ga10Forms (fill/render), `beneficiary_form_assignment` (extend), `resolveOfficeScope`/`createOfficeScopeResolver` (approver office eligibility), `enforce` (Casbin role check), Modal Forms, the entity-list/table pattern, i18n (en+es). NO DocuSeal.

## Scope (sub-project C)
**Includes:**
1. **Schema:** `form_definition` gains `approvalRequired Boolean` + `approverRoles Json?` (role names). `beneficiary_form_assignment` gains `formStatus` (`draft|pending_approval|approved|rejected`, nullable until first save), `approvalRequired`/`approverRoles` (denormalized at assign time so eligibility is stable), `approvedBy` (FK user), `approvedAt`, `rejectionReason`. Keep the existing `status` (assignment lifecycle) untouched; `formStatus` is the new form lifecycle. `form_response.status` extended to allow `draft|pending_approval|approved|rejected`.
2. **Backend (extend `beneficiary-form.service.ts` + new approval service):**
   - `saveDraft(ctx, assignmentId, values)` → upsert a `form_response` (status `draft`), set assignment.formStatus=`draft`.
   - `submitForm(ctx, assignmentId, values)` → finalize the response; if the assignment's `approvalRequired` → formStatus=`pending_approval` (response status `pending_approval`); else formStatus=`approved` (response `approved`) + assignment.status=`completed`.
   - `approveForm(ctx, assignmentId, comment?)` / `rejectForm(ctx, assignmentId, reason)` → gated: caller's roles ∩ assignment.approverRoles non-empty AND beneficiary's office ∈ caller's office scope (via resolveOfficeScope/office subtree). approve → formStatus=`approved` + approvedBy/At + assignment.status=`completed`; reject → formStatus=`rejected` + rejectionReason (filler can re-submit → back to pending_approval).
   - `listPendingValidation(ctx, opts)` → all assignments with formStatus=`pending_approval` whose beneficiary office is in the caller's scope AND the caller's roles ∩ approverRoles (i.e. only what THIS user can approve), hydrated (beneficiary name+caseCode, form name, submitted date, submitter).
   - `assignForm` denormalizes approvalRequired/approverRoles from the form_definition at assign time.
3. **Endpoints:** `POST .../forms/[assignmentId]/draft`, `POST .../forms/[assignmentId]/submit`, `POST .../forms/[assignmentId]/approve`, `POST .../forms/[assignmentId]/reject`, `GET /api/forms/pending-validation`. Zod for each.
4. **UI:**
   - **FormsTab + FormFillModal:** status badges (Draft/Pending approval/Approved/Rejected); FormFillModal gets **Save draft** + **Submit**; after submit-with-approvalRequired show "Sent for validation"; rejected shows the reason + allows re-submit; approved is read-only + shows approver + date.
   - **Approve/Reject actions** on a pending row, visible only to eligible approvers (the row carries `canApprove`).
   - **Global "Validations" page** `/validations` (+ Operations nav entry): the caller's pending-validation queue (beneficiary, form, submitted, submitter) with Approve/Reject (+ comment) → refetch. Also a count for a future dashboard KPI.
   - **Form authoring:** expose `approvalRequired` + `approverRoles` on the form-definition authoring/admin surface (if quick; else seed-only + note as follow-up).
5. **Seed:** mark one demo `form_definition` `approvalRequired=true` with `approverRoles=['supervisor']` (or an existing role) so the flow is testable; ensure a user with that role exists.

**Out of scope (later):** cross-service Final visibility nuance (sub-project D concern); Outcomes extraction from Final forms (= sub-project D); dashboard widget wiring (provide the count endpoint; widget is E).

## Approver eligibility (the core rule)
A user may approve an assignment iff: (a) `enforce(roles, 'form:*'|'beneficiary:*', 'write')` (can act on forms) AND (b) `roles ∩ assignment.approverRoles ≠ ∅` AND (c) the beneficiary's `officeId` is within the caller's office scope (`resolveOfficeScope` → if `undefined` admin=all; else the beneficiary office ∈ the scope set, which already includes descendants — for approver-up-the-tree we accept same-office-or-ancestor: simplest correct rule = beneficiary office ∈ caller's reachable scope). Implement as a shared `canApproveAssignment(ctx, assignment)` helper used by approve/reject + the list's `canApprove` flag + the eligibility filter in listPendingValidation.

## Plan
Detailed in `docs/superpowers/plans/2026-06-19-casper-sub-c-forms-workflow.md`. Single migration; 5 tasks (schema+seed → backend+tests → FormsTab/FormFillModal UI → global /validations page+nav → verification). NOTE: restart `next dev` after the migration (memory `dev-server-restart-after-migration`).

## Risks / decisions
- `approverRoles` denormalized onto the assignment at assign time (stable eligibility); the form_definition holds the authoring default.
- `formStatus` is separate from the existing assignment `status` to avoid breaking current pending/completed semantics; on submit/approve we also set `status='completed'` so existing list logic still works.
- Office eligibility uses the existing reachable-scope (descendants). Approving "up the tree" (supervisor in a parent office) is covered because a parent-office user's scope includes the child office. A child-office user cannot approve a parent-office beneficiary (correct).
- form_response reuse: drafts upsert one response per assignment (don't accumulate); keep `recordModel='beneficiary_form_assignment'`/`recordId=assignmentId` to tie the response to the assignment.
