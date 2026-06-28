# [WIZ-EPIC] wiz-6-finish — Finalización + Creación del Template

> Lee `.claude/report-wizard-epic/wiz-6-finish.md` antes de ejecutar.  
> Requiere todos los pasos anteriores.

## Resumen

Conecta la data final del wizard con `POST /api/reports/templates`, construye el `Datasource` objeto a partir de `WizardData`, aplica las transformaciones del ColumnManager a los datos raw, reemplaza el placeholder `"__ds__"` del layout IA, y redirige al designer.

Incluye i18n final para los 7 idiomas y regression check del designer existente.
