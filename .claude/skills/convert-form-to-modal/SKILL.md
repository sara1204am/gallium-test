---
description: Convert a standalone add/edit form page into the Modal Forms pattern (intercepting + parallel routes, `@modal` slot).
---

# Convert Form to Modal

Turns a standalone `<entity>/new` or `<entity>/[id]/edit` form **page** into a
form that opens as a modal over its list — using Next.js intercepting + parallel
routes (the `@modal` slot). A hard refresh / deep link still renders the same
form as a full page; the browser Back button closes the modal.

Shell: `apps/web/src/components/modal/`.

## Inputs

- The entity (e.g. `offices`) and its current add/edit route(s).
- Whether `[id]` is a real form, a detail page, or a mixed detail+management
  view (this drives SD-1 — see step 1).

## Steps

1. **Audit `[id]` (SD-1).** Classify the `[id]` route:
   - Has a meaningful read-only detail view → keep `[id]` as the detail page;
     put the edit form at `[id]/edit` (both modal interceptor + full page).
   - Purely a form / management surface (no detail view) → intercept `[id]`
     directly; no `[id]/edit` split.
   - Already a tabbed detail page with no standalone edit form → leave as-is.
2. **Extract the form body** into a chrome-agnostic component
   `apps/web/src/components/<entity>/<Entity>Form.tsx`:
   - Props: `mode: 'create' | 'edit'`, optional `id`, `onDone: () => void`,
     optional `onDirtyChange?: (dirty: boolean) => void`.
   - Owns RHF + Zod + the TanStack Query mutation + validation.
   - Renders **only fields + a submit row** — no page header, no dialog header.
   - On success calls the injected `onDone()`.
   - Propagate dirty state in a `useEffect` keyed on `[isDirty, onDirtyChange]`
     — **never call `onDirtyChange` in the render body** (infinite-render bug).
3. **Add the intercepted modal render** under
   `apps/web/src/app/(dashboard)/@modal/(.)<entity>/new/page.tsx` (and
   `(.)<entity>/[id]/edit/page.tsx` or `(.)<entity>/[id]/page.tsx` per SD-1).
   It is a `'use client'` component that:
   - imports `RouteModal` from `@/components/modal/RouteModal`,
   - builds `onDone` = `router.back()` + `router.refresh()`,
   - tracks the body's dirty state via `useState` + `onDirtyChange`,
   - wraps the body in `<RouteModal titleKey="…" size="md" isDirty={isDirty}>`.
4. **Keep / normalise the full-page fallback** at `<entity>/new/page.tsx`
   (and `[id]/edit/page.tsx`) — same body, page chrome (`<FormPageShell>`);
   `onDone` here navigates with `router.push('<list>')`.
5. **Update the list page's Add/Edit controls** to `<Link href="…/new">` /
   `<Link href="…/[id]/edit">` so a soft navigation triggers interception.
6. **i18n.** Every visible string via `useTranslations()`; new modal titles +
   error/empty strings go through the `add-translation-key` skill and are
   propagated to all 7 locales (`pnpm i18n:sync`).
7. **Tests (RTL).** Form-body submit + validation; `<RouteModal>` focus trap /
   ESC / dirty-guard if not already covered.

## Conventions

- The modal **is** the route — close == `router.back()`. Never add a separate
  "close" state.
- Dirty-guard on by default (`<RouteModal isDirty>` from RHF `formState.isDirty`).
- Both the interceptor and the full page import the **same** form body.
- Nested "quick add" flows inside a form use a tiny local-state modal
  (`useState`), not a second `@modal` slot (SD-2).

## Rules

- `react-patterns.md` — `'use client'` only on the interceptor + body; one
  component per file.
- `forms-engine.md` — RHF + Zod for the form body.
- `i18n.md` — no hardcoded strings.
- `testing.md` — RTL tests for the body and shell.

## Validation

- Soft nav (clicking Add/Edit) shows the modal over the list.
- Hard refresh / deep link of the modal URL renders the full page.
- Back closes the modal; dirty-guard confirms on unsaved changes.
- `pnpm -w typecheck`, `pnpm -w lint`, `pnpm -w test`,
  `pnpm --filter @ga10/web build` all pass.
