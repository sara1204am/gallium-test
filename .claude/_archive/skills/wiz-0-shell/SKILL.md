# [WIZ-EPIC] wiz-0-shell — Wizard Shell + Card + Steps 1 & 2

> Lee `.claude/report-wizard-epic/wiz-0-shell.md` antes de ejecutar.

## Resumen

Crea el card "Crear reporte" en el hub de reportes y el modal wizard multi-step con:
- Step 1: nombre del reporte
- Step 2: selección de tipo de datasource (tarjetas visuales)
- Componentes base: `WizardModal`, `ColumnManager`, `DataPreview`, `WizardData` types

## No tocar

- `DatasourceEditor.tsx`, canvas, designer, endpoints API existentes
- Ningún archivo fuera de `components/reports/wizard/`, `app/(dashboard)/reports/page.tsx`, `messages/`

## Patrón de referencia

Ver `components/reports/subscription/SubscriptionWizard.tsx` para el patrón de wizard multi-step existente.
