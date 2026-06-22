# Casper A+B · Slice 3 — Rich Log-activity dialog + global Log-hours Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:subagent-driven-development. Steps use `- [ ]`.

**Goal:** A single shared **Log activity** dialog (cascade beneficiary→center→activity, direct/indirect, multi-specialist, deliveryMode/locationDetail, datetime, find-similar advisory, optional group-session multi-beneficiary mode) used from CenterTab, the Hours tab, the detail header, and a new global **/log-hours** page (cross-beneficiary register).

**Architecture:** Backend mostly exists (Slice 0): `logEventService` (multi-specialist), `logBatchService` (group sessions/sessionId), `findSimilarService`, `hoursSummaryService`, beneficiary-search + assignable-workers + available-centers endpoints. Add 3 read endpoints (find-similar route, list-by-specialist route, activities-by-centerId route) then build the shared `LogActivityDialog` + the `/log-hours` page + nav entry, and route all logging entry points through the dialog.

**Decisions (resolving recon's open questions):** (1) find-similar runs after activity+date+hours are set, shows a non-blocking advisory banner. (2) Add a `centerId`-based activities route so the dialog works without an enrollment. (3) /log-hours lists the **current user's** events across beneficiaries (specialist or creator), gated by `beneficiary:* read`. (4) The dialog **replaces** HoursTab's raw inputs and CenterTab's `LogCenterActivityForm` (single entry point). (5) Group mode = a toggle in the dialog that switches the beneficiary field to multi-select → `logBatchService`.

**Tech Stack:** Next.js 15, Prisma, Zod, Vitest, next-intl, PrimeReact (AutoComplete, MultiSelect, Dropdown, SelectButton, Calendar, InputNumber, InputTextarea, DataTable), TanStack Query. NO migration → no server restart. Login superadmin@ga10.com/sample, :3650.

**Spec:** `docs/superpowers/specs/2026-06-18-casper-ux-gestion-casos-design.md`. Catalog `DELIVERY_MODE` (UPPER_SNAKE) seeded.

---

### Task 1: Backend — find-similar, by-specialist, activities-by-center routes (TDD)

**Files:**
- Modify: `src/server/services/center-catalog.service.ts` — refactor `listCenterActivitiesService` to accept EITHER `{enrollmentId}` OR `{centerId}` (resolve center directly when centerId given; keep enrollment ownership guard when enrollmentId given). Add `listCenterActivitiesByCenterService(ctx, beneficiaryId, centerId)` that verifies the center is in the beneficiary's office (via office_center) then returns its activities.
- Modify: `src/server/services/activity-event.service.ts` — add `listEventsBySpecialistService(ctx, { specialistId?, limit })` returning that user's events across beneficiaries (via `activity_event_specialist` junction where userId = specialistId, OR createdBy = specialistId), hydrating beneficiary {id, firstName, lastName, caseCode}, center {name}, activity {name}, + specialists list; default specialistId = ctx.user.id; cap 200, order eventDate desc.
- Create routes: `src/app/api/beneficiaries/[id]/activity-events/find-similar/route.ts` (GET ?activityId=&eventDate=&hours=), `src/app/api/beneficiaries/[id]/center-activities/route.ts` (GET ?centerId=), `src/app/api/activity-events/route.ts` (GET ?specialistId= — defaults to current user).
- Modify: `src/lib/api/docs-hours.ts` — helpers `findSimilarActivity(bid, {activityId,eventDate,hours})`, `listActivitiesByCenter(bid, centerId)`, `listMyActivityEvents(params?)`.
- Tests: `src/server/services/activity-event.by-specialist.test.ts`, extend `center-catalog.test.ts` for the centerId path.

- [ ] **Step 1: Refactor activities-by-center.** Make `listCenterActivitiesService` accept a discriminated arg `{ enrollmentId } | { centerId }`; for centerId, verify `office_center` linkage to the beneficiary's office (reuse the available-centers check); de-dup activities the same way. Keep the existing enrollment route working (it calls the enrollment variant). Add the `center-activities?centerId=` route.
- [ ] **Step 2: TDD by-specialist.** Test `listEventsBySpecialistService`: returns events where the user is in `activity_event_specialist` (or creator), across beneficiaries, hydrated; defaults to ctx.user.id; respects limit. Implement. Run vitest.
- [ ] **Step 3: find-similar route.** GET parses `activityId`, `eventDate` (ISO), `hours` (number) from query (zod), calls `findSimilarService`, returns `{ rows }`. (Service already exists + is unit-covered.)
- [ ] **Step 4: by-specialist route** GET `/api/activity-events?specialistId=` → `listEventsBySpecialistService` (default current user). withAuth + beneficiary:* read enforce (or staff role). 
- [ ] **Step 5: client helpers** in `docs-hours.ts`.
- [ ] **Step 6:** typecheck 0 + new tests pass + no regression. Commit `feat(casper): activity-event find-similar + by-specialist + activities-by-center routes`.

---

### Task 2: Shared LogActivityDialog component

**Files:**
- Create: `src/components/beneficiaries/LogActivityDialog.tsx` (the shared dialog body) + a modal wrapper or reuse `ModalFormShell`.
- Use: beneficiary-search (`/api/beneficiaries/search`), assignable-workers (`/api/staff/assignable`), available-centers, center-activities (new), find-similar (new), DELIVERY_MODE catalog.

- [ ] **Step 1:** Props: `{ mode: 'single'|'group', lockBeneficiary?: {id,name}, lockCenterId?, lockActivityId?, defaultBeneficiaryId?, onLogged }`. Fields, in order: 
  - **Kind** SelectButton (direct/indirect; default direct) — when locked from a center context, still editable.
  - **Beneficiary(ies)**: single mode = AutoComplete (beneficiary-search) unless `lockBeneficiary` (show locked chip); group mode = MultiSelect/AutoComplete-multiple.
  - **Center**: Dropdown from `listAvailableCenters(beneficiaryId)` (single mode); hidden/locked when `lockCenterId`.
  - **Activity**: Dropdown from `listActivitiesByCenter(beneficiaryId, centerId)` (or center-activities by enrollment when in CenterTab); required.
  - **Date/time**: Calendar (showTime), maxDate = now.
  - **Specialist(s)**: MultiSelect from `listAssignableWorkers(officeId)` (default = current user; creator = first).
  - **Hours**: InputNumber (min 0.25 step 0.25 default 1).
  - **Delivery mode** (direct only): Dropdown from DELIVERY_MODE catalog. **Location detail** (direct only): InputText.
  - **Notes**: InputTextarea.
- [ ] **Step 2: find-similar advisory.** When (activityId && date && hours) are set in single mode, call `findSimilarActivity` (debounced); if matches, show a non-blocking warning banner listing the near-duplicate(s); do not block submit.
- [ ] **Step 3: submit.** single mode → `logActivityEvent(beneficiaryId, { activityId, centerId, hours, hoursKind, eventDate, specialistIds, deliveryMode, locationDetail, notes })`. group mode → `logActivityBatch({ beneficiaryIds, activityId, centerId, hours, hoursKind, eventDate, specialistIds, ... })` (client helper for the existing `/api/admin/activity-events/batch`; add if missing). On success → `onLogged()` + reset.
- [ ] **Step 4:** cascade reactivity (center change → reload activities; beneficiary change (single) → reload centers + office-scoped specialists). Disable submit until required fields set. i18n keys (en+es).
- [ ] **Step 5:** typecheck 0. Commit `feat(casper): shared LogActivityDialog (cascade, multi-specialist, deliveryMode, find-similar, group mode)`.

---

### Task 3: Route all logging entry points through the dialog

**Files:**
- Modify: `tabs/CenterTab.tsx` (replace `LogCenterActivityForm` usage with `LogActivityDialog` pre-bound to beneficiary+center+enrollment, kind editable), 
- Modify: `tabs/HoursTab.tsx` (replace raw inputs: show the hours summary + a "Log activity" button that opens `LogActivityDialog` for this beneficiary; keep the events list), 
- Modify: `BeneficiaryDetailHeader.tsx` (add a "Log hours" button opening the dialog pre-bound to this beneficiary).
- Optionally delete `LogCenterActivityForm.tsx` if fully superseded (or keep as a thin wrapper).

- [ ] **Step 1:** CenterTab "+Add activity" → opens `LogActivityDialog` with `lockBeneficiary` + `lockCenterId` (+ pass enrollmentId so activities load via the enrollment route); on logged → refresh feed + hours.
- [ ] **Step 2:** HoursTab → summary tiles (direct/indirect/total from `hoursSummaryService`) + events list + "Log activity" button → dialog (beneficiary pre-bound, center optional). Remove raw activityId/hours/kind inputs.
- [ ] **Step 3:** Header "Log hours" button (canWrite) → dialog pre-bound to beneficiary.
- [ ] **Step 4:** typecheck 0. Commit `feat(casper): route CenterTab/Hours/header logging through the shared dialog`.

---

### Task 4: Global /log-hours page + nav entry

**Files:**
- Create: `src/app/(dashboard)/log-hours/page.tsx` (+ list client).
- Modify: `src/components/AppShell/nav-config.ts` (add Operations → Log hours link `/log-hours`, icon `pi pi-clock`, i18n key).
- Use: `listMyActivityEvents()` (Task 1) + `LogActivityDialog` (group/full mode).

- [ ] **Step 1:** Page: a DataTable (reuse the SubscriptionList/DataTable pattern) of the current user's events: columns Date/time, Kind (pill), Beneficiary (chip → `/beneficiaries/<id>`), Activity, Center, Hours, Caseworker(s). Client-fetch via `listMyActivityEvents`, search + sort client-side. A "+ Log hours" button opens `LogActivityDialog` (full pickers, beneficiary not locked; group toggle available); on logged → refetch.
- [ ] **Step 2:** Nav entry under Operations. Add i18n key `nav.items.logHours` (en+es). Confirm the route renders within the (dashboard) shell.
- [ ] **Step 3:** typecheck 0. Commit `feat(casper): global /log-hours register page + nav entry`.

---

### Task 5: Slice 3 verification gate (Playwright)

- [ ] **Step 1:** typecheck 0 + all Slice 3 unit tests pass.
- [ ] **Step 2: Playwright (login superadmin@ga10.com/sample, :3650).** 
  1. From a CenterTab, "+Add activity" → the shared dialog opens with beneficiary+center locked; pick an activity, set hours, **add a second specialist** (multi-select), set delivery mode + location, log → appears in the center feed with the specialists.
  2. Log the SAME activity/date/hours again → the **find-similar advisory** appears.
  3. Open `/log-hours` from the nav → the register lists the just-logged events (beneficiary, activity, center, hours, caseworkers) → "+ Log hours" opens the dialog with full pickers → log against a searched beneficiary → row appears.
  4. (If group mode built) toggle group → pick 2 beneficiaries → log → both get the event with a shared session.
  Capture screenshots.
- [ ] **Step 3:** Clean up test events (soft-delete via DB).

---

## Self-review notes
- Spec coverage: rich dialog (T2) with cascade/multi-specialist/deliveryMode/find-similar/group; routed through all entry points (T3); global register (T4); backed by 3 new endpoints (T1). Verification (T5).
- Risks: (a) group-mode multi-beneficiary in one dialog adds complexity — if it balloons, ship single-mode + a "group" follow-up (note in T2). (b) AutoComplete beneficiary search UX + office-scoped specialist loading when beneficiary changes. (c) find-similar debounce to avoid request spam. (d) deliveryMode options come from DELIVERY_MODE catalog (cache: fresh server already has it).
- Carry-over follow-ups from Slice 2 to fold in opportunistically: AddCenterForm dirty-guard-on-submit; serviceName='' in ActivityBrief.
