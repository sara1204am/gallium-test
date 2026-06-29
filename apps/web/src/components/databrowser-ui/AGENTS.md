# databrowser-ui

Shared bespoke `.g-*` primitives for the **DataBrowser + Library redesign**
(Spec B: `tmp/databrowser-2/.../uploads/databrowser-library-redesign-spec-2026-06-04.md`).
The runnable prototype in `tmp/databrowser-2/databrowser-2/` is the visual law.

## Rules

- **No PrimeReact** here. Visuals come entirely from `.g-*` classes in
  `src/styles/gallium.css`. Never invent a color/size/radius/shadow not grounded
  in the `--g-*` tokens.
- Primitives that already exist for Alerts are **re-exported**: `Icon` from
  `components/alerts/Icon`, and `Checkbox`/`Avatar`/`Select` from
  `components/alerts/primitives`. Do not fork them.
- Primitives missing from Alerts are added here as `.g-*`-styled wrappers:
  Tag, Switch, Segment, IconButton, Menu, Modal, ConfirmDialog, EmptyState,
  ErrorBox, Banner, Skeleton. Toasts reuse the global app `useToast`
  (re-exported via `primitives.tsx`); no bespoke toast primitive ships here.
- All user-visible strings via `useTranslations('dataBrowser')` — no hardcoded text.
- One component per file; named export; file name = component name. `'use client'`
  only when state/refs/effects/handlers are needed.
- Logical CSS props only (RTL): `margin-inline-*`, never `left/right` literals.
- `any` is forbidden; `Row = Record<string, any>` (in `DataBrowser/types.ts`) is the
  single sanctioned exception. `safeGet` takes `Record<string, unknown>`.

## Files

- `primitives.tsx` — re-exports from Alerts (Icon, Checkbox, Avatar, Select) + the
  app `useToast`. The redesign reuses the global PrimeReact-backed toast — it does
  **not** ship a bespoke `.g-toasts` toast (that CSS is unused).
- `Tag.tsx`, `Switch.tsx`, `Segment.tsx`, `IconButton.tsx`, `Menu.tsx`, `Modal.tsx`,
  `ConfirmDialog.tsx`, `EmptyState.tsx`, `ErrorBox.tsx`, `Banner.tsx`, `Skeleton.tsx`
  — new `.g-*`-styled primitives. `Modal` wraps `@/components/ui/AppDialog`
  (PrimeReact Dialog → focus trap / aria-modal); sizes `sm|md|lg`.
- `safeGet.ts` — defensive cell accessor (null/empty → em-dash). Used by all cell renderers.
- `useClickOutside.ts` — outside-mousedown + Esc close, shared by Menu / popovers.
- `index.ts` — barrel.
