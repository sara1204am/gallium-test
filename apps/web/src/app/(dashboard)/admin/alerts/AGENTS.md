# Alerts module (`/admin/alerts`)

Broadcast messages / notifications / warnings to users, roles, offices, or everyone. Rebuilt from scratch 2026-06 against the approved prototype in `tmp/alerts/alerts/alerts/` (the design law) — the `.g-*` gallium classes reproduce it 1:1. Locked decisions: see the session memory `alerts-refactor-decisions`.

## Structure

```
alerts/
├── page.tsx                  # RSC shell: <main> bounded flex column + <AlertListClient/>
├── alert-list-client.tsx     # 'use client' — owns EVERYTHING for this module:
│                             #   header (breadcrumb/title/Create button), useInfiniteQuery list with filters
│                             #   (type/priority/status/search), table+cards toggle, sortable cols, bulk bar
│                             #   (read/delete), CSV export + PDF toast, push opt-in banner (UI-only), infinite
│                             #   scroll (8 then +8 via IntersectionObserver), skeleton/error/empty states, AND
│                             #   the create/detail/edit modals + the single confirm dialog (see below).
├── modals.tsx                # local <Modal>/<ConfirmDialog> — thin shims over the canonical
│                             #   `AppDialog` (@/components/ui/AppDialog) that preserve the legacy API
│                             #   (open/onClose/size/dirty + ESC/overlay-click close, dirty guard) and the
│                             #   bespoke confirm markup (alert-tone icon, .g-confirm skin).
├── new/page.tsx              # Modal-Forms deep-link fallback (assistant prefill) — see "Exception" below.
└── alert-list-client.test.tsx
```

**Modal-only, state-driven (no route navigation) for in-list flows.** `alert-list-client.tsx` holds a `route`
state (`{kind:'list'} | {kind:'create'} | {kind:'detail',id} | {kind:'edit',id}`); the Create button, row click,
detail-footer Edit, etc. are all `setRoute` transitions — there are NO `[id]`/`[id]/edit` page routes.
Create/detail/edit render in place via `<Modal size="lg">` from `modals.tsx`, with `<AlertForm>` (create/edit) /
`<AlertDetailBody>` (detail) as the bodies. The detail modal footer is Close / Edit (only if `!sent`) /
Mark read / Send now (only if `!sent`) / Delete. ESC + overlay-click close, with a discard-changes confirm when
the create/edit form is dirty.

**Exception — the `new/` deep-link route.** A standalone `new/page.tsx` (+ its `@modal/(.)admin/alerts/new`
interceptor under `(dashboard)/@modal/`) DOES exist: it is the Modal-Forms full-page fallback hit on hard
navigation / deep link, mainly for the AI assistant's `?title=&content=&scheduledAt=&recipients=` prefill
(`alertInitialFromParams` in `src/components/alerts/prefill.ts`). Both render the same `<AlertForm>` body. This
is NOT used by the in-list Create button (that stays state-driven via `setRoute({kind:'create'})`).

**One confirm dialog.** A single `confirm` state object `{title,message,tone,confirmLabel,icon,onConfirm}|null`
is rendered by ONE `<ConfirmDialog>` (an `AppDialog` carrying the `.g-confirm` skin). Used for delete-one,
bulk-delete, send-now, and discard-unsaved-changes. NO imperative PrimeReact `confirmDialog()` /
`primereact/confirmdialog` anywhere in this module (a delete shows exactly one dialog) —
`document.querySelectorAll('.g-confirm').length === 1`.

Shared, cross-feature pieces in `src/components/alerts/`: `AlertForm.tsx` (create/edit; `onDone` after save,
`onCancel` for the dirty-guarded close, `onDirtyChange`), `AlertDetailBody.tsx` (meta grid, recipient chips
resolved to real role/office/user names via listRoles/listOffices/listAdminUsers, message, read receipts),
`RecipientPicker.tsx` (debounced grouped search, broadcast lock, audience hint, portal-to-body dropdown),
`primitives.tsx` (TypeTag/StatusTag/PriorityPill/Checkbox/Avatar/Select + formatting helpers),
`Icon.tsx` (stroke-glyph set ported from the prototype), `to-form-initial-data.tsx` (AlertRow → form shape),
`prefill.ts` (`alertInitialFromParams` — assistant query-param prefill, used by the `new/` deep-link route).
(`AlertDetailActions.tsx` was removed — its actions are now the detail-modal footer in the list client.)

## Conventions

- **i18n:** `useTranslations('adminPages.alerts')` is the module namespace (types/priority/status/columns/
  actions/filters/bulk/export/push/empty/errors/form/validation/picker/detail/confirm/toast). All strings via
  next-intl; keys exist in all 7 locales (real en/es; de/fr/it/pt/ar carry English stubs — refine later).
- **Client types:** import `AlertRow`/`AlertUserRow`/`AlertRecipientType`/`AlertRecipientInput`/`AlertTemplateRow`/
  `ALERT_TYPE_KEYS`/`ALERT_PRIORITY_KEYS`/`alertStatus` from `@ga10/shared`; API fns from `@/lib/api/alert`.
  NEVER import `@prisma/client` in client components.
- **Server:** routes under `src/app/api/admin/alerts/*` (+ `alert-templates`) → `withAuth` + Zod
  (`src/server/http/schemas/alert.ts`) → `alert.service.ts` → `alert.repository.ts`. Permission enforced in the
  route via `_helpers.requireAlertPermission(roles, 'read'|'write')` (casbin `alert:*`). `/read` + `/bulk-read`
  need auth only (a user marks their own receipts). Send is atomic (`tryMarkAlertSent` — `updateMany sent
  false→true`) then batched (50 / 100ms, `Promise.allSettled`) fan-out to the `notification` + `email` queues.
- **DB:** `alert` / `alert_recipient` (user|role|office|all) / `alert_user` (fan-out + `readAt` receipt) /
  `alert_template`. type 1-4 (message/notification/warning/error), priority 1-3 (low/medium/high), soft-delete,
  cursor pagination (newest-first on createdAt+id).
- **Worker:** `apps/worker/src/scheduler/alert-scheduled.scheduler.ts` (SimpleIntervalJob, gated by
  `SCHEDULER_ALERT_SCHEDULED_ENABLED`) → `jobs/alert-scheduled.job.ts` re-implements claim+fan-out worker-local
  (no apps/web alias, separate Prisma). No WebSocket / LLM here.
- **Layout:** sticky table header + table-body-only scroll (prototype behaviour). `page.tsx`'s `<main>` is a
  bounded flex column (`height:100%; display:flex; flexDirection:column; minHeight:0`) filling the AppShell
  `<main class="flex-1 overflow-y-auto">` (a flex-1 child of a 100vh column, so `height:100%` is definite). The
  list root + body are `flex:1 1 0; minHeight:0`; the `.g-table-wrap` (and cards container) are the only
  `overflowY:auto` scrollers, with `.g-table thead th { position:sticky; top:0 }`; the IntersectionObserver root
  is that scroll container. This bounded-height chain is REQUIRED — without it the `flex:1 1 0` body collapses to
  0 height, so use `page.tsx`'s `height:100%` main, NOT the shared `fullWidthPage`.
- **e2e:** `apps/web/e2e/alerts.spec.ts` (auth: superadmin@ga10.com). Dev server runs on port 3650.

## Deferred / known

- **Push notifications:** banner is UI-only (enable → toast + localStorage). No VAPID / service worker /
  `push_subscription` / push queue (spec Phase 9 deliberately out of scope).
- **PDF export:** toast placeholder only; CSV export is real (client-side blob).
- **Filters:** type/priority/status/search only — `createdBy` / date-range (spec Phase 7) intentionally omitted
  (not in the prototype).
- **No WebSocket `alert:new`** for this module. (The separate standalone-forms feature still emits it from
  `apps/worker/src/jobs/standalone-alert.job.ts` — that job + `standalone-alert.queue.ts` are NOT part of this
  module and must be left intact.)
- **AlertForm uses `useState`** (the prototype is the design law) rather than RHF+Zod — a conscious deviation
  from `.claude/rules/react-patterns.md`; revisit if standardizing.
- **Pre-existing, unrelated:** this branch base (`a41fd61`) has an `office_ai_settings` schema/DB drift (model +
  repo + `/api/admin/ai-settings` reference a table dropped by `refactor_office_model`). Left untouched — out of
  alerts scope.
