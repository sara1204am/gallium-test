# ui — Shared primitives

Cross-feature low-level UI primitives.

## Files

- `AppDialog.tsx` — the app-wide wrapper around PrimeReact's `Dialog`. Re-exports the full `Dialog` prop surface plus the **D6** policy: non-closable dialogs are forced non-draggable / non-resizable, and `dismissableMask` / `closeOnEscape` default to `closable`. Use this instead of importing `primereact/dialog` directly.
- `AppDialog.test.tsx` — co-located unit test.

## Consumers

Widely used — every modal/dialog in the app (~78 import sites), e.g. dms, catalog, address-book, notifications dialogs.

## Notes

- Thin presentational wrapper; no i18n (`ariaCloseIconLabel` defaults to `'Close'` and is passed by callers).
