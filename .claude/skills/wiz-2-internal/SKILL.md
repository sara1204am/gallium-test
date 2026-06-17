# [WIZ-EPIC] wiz-2-internal — Internal Whitelisted Query

> Lee `.claude/report-wizard-epic/wiz-2-internal.md` antes de ejecutar.  
> Requiere `wiz-0-shell` completo.

## Resumen

Paso de "Internal Query" del wizard: selección de query whitelisted, radio single/multiple row, parámetros de prueba con defaults del backend, preview con datos reales de la DB, y ColumnManager.

Reutiliza `GET /api/reports/queries` existente y crea `POST /api/reports/wizard/query-preview`.
