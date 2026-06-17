# [WIZ-EPIC] wiz-5-ai — AI Layer: Column Suggest + Layout Generate

> Lee `.claude/report-wizard-epic/wiz-5-ai.md` antes de ejecutar.  
> Requiere wiz-0-shell + al menos wiz-1-static.  
> **Usar Opus para layout generation** (caro en tokens — ver rate limiting en el plan).

## Resumen

Dos features de IA opcionales en el wizard:
1. Botón "✨ Sugerir mejoras" en el ColumnManager → tipos, labels, columnas calculadas
2. Step final "Generar layout con IA" → `CanvasState` con elementos del designer actual

El layout generado usa SOLO los tipos de elementos ya existentes en `elementConfig.ts`. El `datasourceId` usa el placeholder `"__ds__"` que `wiz-6-finish` reemplaza al crear el template.
