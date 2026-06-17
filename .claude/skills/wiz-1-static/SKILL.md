# [WIZ-EPIC] wiz-1-static — Static Data: JSON + CSV

> Lee `.claude/report-wizard-epic/wiz-1-static.md` antes de ejecutar.  
> Requiere `wiz-0-shell` completo.

## Resumen

Implementa el step "Static Data" del wizard:
- Editor JSON con validación en tiempo real
- Import CSV/XLSX con preview de hojas y datos
- `POST /api/reports/wizard/csv-parse` (papaparse + SheetJS)
- Integración con `ColumnManager` compartido

## Dependencias de packages (agregar si no están)

- `papaparse` + `@types/papaparse`
- `xlsx` (SheetJS)
