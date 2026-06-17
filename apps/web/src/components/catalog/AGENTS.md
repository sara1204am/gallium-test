# catalog — Catalog workbench dialogs + translation editor

UI pieces for the `admin/catalogs` workbench: bulk export, CSV import wizard, and a multi-locale translation editor.

## Files

- `CatalogExportDialog.tsx` — multi-select catalogs + format (CSV/XLSX/JSON) + option toggles, calls `exportCatalogs` (`@/lib/api/catalog-export`); lists catalogs via `@/lib/api/catalog`.
- `CatalogImportDialog.tsx` — 4-step wizard (upload → map → preview → result). Parses CSV client-side (`csv-parse/sync`), auto-detects column mapping, runs dry-run + execute via `executeImport` (`@/lib/api/catalog-import`).
- `TranslationEditor.tsx` — per-field multi-locale editor with language tabs, AI suggestions, RTL preview. Driven by the `useCatalogTranslation` hook + `LOCALE_CONFIG`.
- `TranslationCell.tsx` — thin compact/inline wrapper around `TranslationEditor` for in-table editing.

## Consumers

`app/(dashboard)/admin/catalogs/components/CatalogWorkbench.tsx`.

## Notes

- Dialogs wrap `@/components/ui/AppDialog` (PrimeReact). i18n: `dashboardPages` (workbench) and `catalogTranslation` (editor/cell).
- `TranslationEditor`/`TranslationCell` use inline styles, not PrimeReact.
