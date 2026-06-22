# Casper A+B · Slice 2 — Enrollment picker + per-center workspace Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:subagent-driven-development. Steps use `- [ ]`.

**Goal:** Replace the raw `EnrollmentsTab` with a real enrollment flow: an **Add Center** picker modal, **dynamic per-center tabs**, and a **CenterTab** workspace (enrollment metadata, service chips, Close enrollment, a per-center activity feed + center-scoped activity logging).

**Architecture:** Backend already has center_enrollment + activity_event (Slices 0/1). Add 3 read endpoints (centers-available-to-office, activities-offered-by-a-center, events-by-enrollment) + hydrate `EnrollmentRow` with center metadata + the center's services. Frontend: `page.tsx` (client) builds tabs = static TABS + one per open/closed enrollment; a new `CenterTab` renders the workspace; an `AddCenterModal` (Modal Forms pattern) drives enrollment; an "Add Center" button goes in the detail header. Center-scoped activity logging in Slice 2 is a focused picker (activity-by-center + hours + direct/indirect); the full multi-specialist/deliveryMode/find-similar dialog is Slice 3.

**Tech Stack:** Next.js 15 App Router (client components), Prisma, Zod, Vitest, next-intl, PrimeReact, TanStack Query. Commands `pnpm --filter @ga10/web ...`; DB scripts need `dotenv -e ../../.env --`. **The dev server must be restarted after any migration** (see memory `dev-server-restart-after-migration`); Slice 2 adds NO migration, so no restart needed. Login `superadmin@ga10.com`/`sample`, app :3650.

**Spec:** `docs/superpowers/specs/2026-06-18-casper-ux-gestion-casos-design.md`. Catalog codes are UPPER_SNAKE (`ENROLLMENT_REASON`, `CLOSURE_REASON`).

---

### Task 1: Backend — hydrate enrollments + 3 read endpoints (TDD)

**Files:**
- Modify: `src/server/repositories/center-enrollment.repository.ts` (include center name/icon/color + the center's services on `listByBeneficiary`/`findById`); `src/lib/api/beneficiary-case.ts` (extend `EnrollmentRow`).
- Create: `src/server/services/center-catalog.service.ts` (`listAvailableCentersService(ctx, beneficiaryId)` → centers linked to the beneficiary's office via `office_center`, each with services via `center_service`; `listCenterActivitiesService(ctx, beneficiaryId, enrollmentId)` → activities offered by that enrollment's center via center_service→service_activity).
- Modify: `src/server/services/activity-event.service.ts` (add `listEventsByEnrollmentService(ctx, beneficiaryId, enrollmentId)` filtering by the enrollment's centerId, hydrating activity name/icon/color).
- Create routes: `src/app/api/beneficiaries/[id]/available-centers/route.ts` (GET), `src/app/api/beneficiaries/[id]/enrollments/[enrollmentId]/activities/route.ts` (GET), `src/app/api/beneficiaries/[id]/enrollments/[enrollmentId]/events/route.ts` (GET).
- Modify: `src/lib/api/beneficiary-case.ts` + `src/lib/api/docs-hours.ts` (client helpers `listAvailableCenters`, `listCenterActivities`, `listEnrollmentEvents`).
- Tests: `src/server/services/center-catalog.test.ts`, `src/server/services/activity-event.by-enrollment.test.ts`.

- [ ] **Step 1: Enrich enrollment repo.** In `center-enrollment.repository.ts`, change `listByBeneficiary` + `findById` to `include: { center: { select: { id, code, name, nameTranslations, icon, color, services: { where: { softDelete:false, status:true }, select: { service: { select: { id, code, name, nameTranslations, icon, color } } }, orderBy: { sortOrder:'asc' } } } } }`. Map the result so `EnrollmentRow` carries `center: { id, name, icon, color }` and `services: { id, code, name, icon, color }[]`. Keep existing fields.
- [ ] **Step 2: Extend `EnrollmentRow`** (server repo type + `src/lib/api/beneficiary-case.ts` client type) with `center` + `services` + `enrollmentReasonCode`/`closureReasonCode`/`enrolledBy`/`closedAt`.
- [ ] **Step 3: TDD `center-catalog.service.ts`.** Write `center-catalog.test.ts` first: `listAvailableCentersService` returns centers for the beneficiary's office (mock prisma `office_center.findMany` / `center.findMany`), each with services; throws/empty when no office. `listCenterActivitiesService` returns the de-duped activities for the enrollment's center (via center_service→service_activity), asserting it resolves the center from the enrollment and de-dups activities shared across services. Then implement the service (reuse `assertBeneficiaryAccess(ctx, beneficiaryId, 'read')`). Run vitest (fail→pass).
- [ ] **Step 4: TDD `listEventsByEnrollmentService`.** Test: returns only events whose `centerId === enrollment.centerId` for the beneficiary, hydrating activity label. Implement in `activity-event.service.ts`. Run vitest.
- [ ] **Step 5: Routes** — mirror the existing nested beneficiary GET routes (`withAuth`, params, `json`). available-centers GET → listAvailableCentersService; enrollments/[enrollmentId]/activities GET → listCenterActivitiesService; enrollments/[enrollmentId]/events GET → listEventsByEnrollmentService.
- [ ] **Step 6: Client helpers** in `beneficiary-case.ts` (listAvailableCenters, listCenterActivities, listEnrollmentEvents) matching the file's `call()` pattern.
- [ ] **Step 7:** `pnpm --filter @ga10/web typecheck` (0) + run the two new tests. Commit `feat(casper): enrollment center hydration + available-centers/center-activities/enrollment-events endpoints`.

---

### Task 2: AddCenterModal + "Add Center" header button

**Files:**
- Create: `src/app/(dashboard)/@modal/(.)beneficiaries/[id]/add-center/page.tsx` (intercepting modal) + `src/app/(dashboard)/beneficiaries/[id]/add-center/page.tsx` (full-page fallback) — mirror the existing `@modal/(.)beneficiaries/[id]/edit` pair.
- Create: `src/components/beneficiaries/AddCenterModal.tsx` (or inline form body reusing `ModalFormShell`).
- Modify: `src/components/beneficiaries/useBeneficiaryCatalogs.ts` (add `ENROLLMENT_REASON` to codes) — only if the modal uses the shared hook; otherwise load via `useCatalogs(['ENROLLMENT_REASON'])`.
- Modify: `src/app/(dashboard)/beneficiaries/[id]/BeneficiaryDetailHeader.tsx` (add an "Add Center" button → links to `/beneficiaries/[id]/add-center`).

- [ ] **Step 1:** Build the modal form: a **center select** (options from `listAvailableCenters(id)`, excluding centers with an already-open enrollment), an **enrollment reason** select (`ENROLLMENT_REASON` catalog), **Recommended by** text, **Notes** textarea. Submit → `enroll(id, { centerId, enrollmentReasonCode, recommendedBy, notes })` (extend the `enroll` client helper to pass the full body — confirm Slice 1 left it accepting these). On success, `onDone` closes the modal + navigates to the new center's tab (`?tab=enrollment_<newId>`) and refreshes.
- [ ] **Step 2:** Add the "Add Center" button to the header (canWrite, not soft-deleted), styled like the other header buttons.
- [ ] **Step 3:** typecheck (0) + verify the modal opens, lists office centers, and enrolling creates an enrollment (Playwright in Task 5). Commit `feat(casper): Add Center enrollment picker modal + header action`.

---

### Task 3: Dynamic per-center tabs + CenterTab workspace

**Files:**
- Modify: `src/app/(dashboard)/beneficiaries/[id]/page.tsx` (build dynamic tabs from enrollments; render CenterTab for `enrollment_*` tabs).
- Create: `src/app/(dashboard)/beneficiaries/[id]/tabs/CenterTab.tsx`.
- Modify: `src/app/(dashboard)/beneficiaries/[id]/tabs/EnrollmentsTab.tsx` — either remove it from the tab list (superseded by per-center tabs) OR slim it to a read-only "all enrollments" overview. Decision: KEEP a slim "Enrollments" overview tab listing all enrollments (active+closed) with links to their center tab + the Add Center button; remove the raw centerId `<input>` enroll control (now done via the modal).

- [ ] **Step 1: Dynamic tabs.** In `page.tsx`, after loading the beneficiary, fetch `listEnrollments(id)` (React Query). Build `dynamicTabs = enrollments.map(e => ({ key: 'enrollment_'+e.id, label: e.center?.name ?? e.centerId, closed: e.status==='closed' }))`. Render them in BOTH the mobile pill nav and desktop rail after the static tabs (closed = greyed but clickable). Widen the `Tab` type to `typeof TABS[number] | \`enrollment_${string}\``. Add a render branch: `tab.startsWith('enrollment_') && <CenterTab beneficiaryId={id} enrollmentId={tab.slice(11)} enrollment={enrollments.find(...)} canWrite={...} />`.
- [ ] **Step 2: CenterTab.** Render: header row with center name + icon/color + status pill; the **service chips** (from `enrollment.services`); enrollment metadata (Enrolled on/by, reason via `labelOf('ENROLLMENT_REASON', enrollmentReasonCode)`, recommended-by, notes); a **Close enrollment** button (calls `closeEnrollment(id, enrollmentId, reason?)` with an optional closure reason select; for closed enrollments show a **Re-enroll** button); and a **feed** of this center's activity events (`listEnrollmentEvents(id, enrollmentId)`) as a table (date, activity label, hours, kind). A **"+ Add activity"** button opens the center-scoped logging form (Task 4). Reuse the DonationsTab fetch→state→reload pattern.
- [ ] **Step 3: Slim EnrollmentsTab** to the overview described above (remove raw enroll input).
- [ ] **Step 4:** typecheck (0); verify dynamic tabs render per enrollment + CenterTab shows metadata/chips/feed (Playwright in Task 5). Commit `feat(casper): dynamic per-center tabs + CenterTab workspace`.

---

### Task 4: Center-scoped activity logging from CenterTab

**Files:**
- Create: `src/components/beneficiaries/LogCenterActivityForm.tsx` (or a modal) used by CenterTab's "+ Add activity".
- Modify: `src/lib/api/docs-hours.ts` if needed.

- [ ] **Step 1:** Build a focused form: **activity select** (options from `listCenterActivities(id, enrollmentId)` — only the center's activities), **hours** (number, step 0.25, default 1), **direct/indirect** toggle, optional **notes**. Submit → `logActivityEvent(id, { activityId, centerId: enrollment.centerId, hours, hoursKind, notes })` (the create endpoint already accepts centerId; specialist defaults to current user server-side). On success, refresh the CenterTab feed + the Hours summary.
- [ ] **Step 2:** Wire it into CenterTab's "+ Add activity" (inline panel or small modal). Keep it simple; the rich multi-specialist/deliveryMode/group/find-similar dialog is Slice 3 and will replace this entry point.
- [ ] **Step 3:** typecheck (0); verify logging an activity from a center tab appears in that center's feed + updates hours (Playwright in Task 5). Commit `feat(casper): center-scoped activity logging in CenterTab`.

---

### Task 5: Slice 2 verification gate (Playwright)

- [ ] **Step 1:** typecheck (0) + run all Slice 2 unit tests (center-catalog, activity-event.by-enrollment) — pass.
- [ ] **Step 2: Playwright (login superadmin@ga10.com / sample, :3650).** On an existing beneficiary: click **Add Center** → modal lists the beneficiary's office centers → pick one + a reason → enroll → a new **per-center tab** appears and is selected → CenterTab shows the center name, **service chips**, enrollment metadata → **+ Add activity** → the activity picker lists ONLY that center's activities → log 1h → it appears in the center feed and the Hours summary increments → **Close enrollment** → the tab greys out / shows Re-enroll. Capture screenshots.
- [ ] **Step 3:** Clean up any test enrollment/events created (soft-delete via DB or the UI).

---

## Self-review notes
- Spec coverage: Add Center picker (T2), per-center tabs + workspace + service chips + close enrollment + feed (T3), center-scoped activity logging (T4), backed by hydration + 3 endpoints (T1). Verification (T5).
- Deferred to Slice 3 (by design): the rich activity dialog (multi-specialist, deliveryMode/location, group sessions, find-similar) + the global `/log-hours` page. Slice 2's "+ Add activity" is the simple center-scoped version; Slice 3 swaps in the shared dialog.
- Risks: (a) `enroll` client helper may need its body widened to pass enrollmentReasonCode/recommendedBy/notes (verify Slice 1's shape). (b) The intercepting modal route pair must mirror the existing edit-modal exactly. (c) Tab-key encoding `enrollment_<id>` must round-trip cleanly in `?tab=`. (d) NO migration in this slice → no server restart needed.
