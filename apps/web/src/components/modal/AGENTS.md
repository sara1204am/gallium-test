# AGENTS.md — Modal Forms shell

> Modal Forms turns every add/edit form into a dialog rendered over its list,
> using Next.js intercepting + parallel routes (the `@modal` slot).
> **Status:** Shipped (2026-05-16). `<RouteModal>` shell + the beneficiaries /
> offices / catalogs conversions (MF-1) and the admin/alerts, admin/consent,
> admin/users (edit + invite) conversions (MF-2). Integrated, de-stubbed, and
> verified by UX-INT.

## Structure

```
components/modal/
├── RouteModal.tsx       the shared ROUTE-driven modal shell (PrimeReact Dialog) —
│                        close = router.back(); ESC + scrim; focus trap +
│                        aria-modal + focus restore; size presets; dirty-guard
│                        confirm; RTL.
├── ModalFormShell.tsx   client glue for `@modal/(.)…` interceptors — tracks the
│                        body's isDirty, builds onDone (router.back + refresh),
│                        wraps the body in <RouteModal>. Render-prop API.
├── FormModal.tsx        the CONTROLLED (state-driven) sibling of <RouteModal> —
│                        same chrome + dirty-guard, but visibility is a `visible`
│                        prop and close is an `onClose` callback (no route / no
│                        URL change). Use for modals opened programmatically from
│                        a button.
├── FormModalShell.tsx   client glue for <FormModal> — tracks the body's isDirty,
│                        builds onDone (clear dirty + onClose; does NOT refresh —
│                        bodies refresh themselves), optional static footer.
│                        Render-prop API. Controlled sibling of <ModalFormShell>.
└── FormPageShell.tsx    page chrome for the full-page fallback — same form body,
                         breadcrumb + title instead of dialog chrome; onDone
                         navigates to the list.
```

### Route-driven vs. controlled

- **Route-driven** (`<RouteModal>` / `<ModalFormShell>`): the modal *is* the route
  (an intercepted `@modal/(.)…` segment). Close = `router.back()`. Used where a
  deep link / hard refresh should land on a full-page fallback.
- **Controlled** (`<FormModal>` / `<FormModalShell>`): visibility is React state
  driven by `visible` / `onClose`. Used for modals opened programmatically from a
  button with no URL change (e.g. the beneficiaries create / edit / add-center
  modals). The form bodies invalidate their own queries / emit their own refresh
  events, so the controlled shell does not call `router.refresh()`.

## How it fits together

1. `(dashboard)/layout.tsx` renders the `@modal` parallel-route slot.
   `(dashboard)/@modal/default.tsx` returns `null`.
2. `@modal/(.)<entity>/new/page.tsx` + `@modal/(.)<entity>/[id]/edit/page.tsx`
   are the intercepted modal renders — each wraps a chrome-agnostic form body
   (`components/<entity>/<Entity>Form.tsx`) in `<RouteModal>` (`<ModalFormShell>`
   is the render-prop glue variant used where the body's dirty state must be
   tracked outside the body).
3. `<entity>/new/page.tsx` + `<entity>/[id]/edit/page.tsx` are the full-page
   fallbacks (hard nav / deep link / no-JS) — same body, in `<FormPageShell>`.

### SD-1 — `[id]` route normalisation (per `MODAL_FORMS_DESIGN.md` §6)

- **beneficiaries, offices** — `[id]` stays a read-only detail page; the edit
  form lives at `[id]/edit` (both modal interceptor + full-page fallback).
- **catalogs** — `[id]` left as a tabbed detail page (no separate `[id]/edit`).
- **admin/alerts, admin/consent, admin/users** — `[id]` is purely a form /
  management view, so the interceptor sits directly on `(.)<entity>/[id]`
  (no `[id]/edit` split). `admin/users/invite` intercepts `(.)admin/users/invite`.

## Contract

- `<RouteModal>` codes against `RouteModalProps` from `@ga10/shared`
  (`titleKey`, `size`, `children`, `isDirty`). Do not fork the contract here.
- Form bodies take `mode: 'create' | 'edit'` + optional `id`, own RHF + Zod +
  the TanStack Query mutation, render only fields + a submit row, and call an
  injected `onDone()` on success.

## Rules

- `react-patterns.md`, `i18n.md` — all visible text via `useTranslations()`.
- The modal *is* the route: never add a separate "close" state; close ==
  `router.back()`. The dirty-guard intercepts every close path.
