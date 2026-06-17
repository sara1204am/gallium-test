Sistema de épica creado — reports-module-rebuild
Estructura de archivos (17 archivos nuevos, todos marcados [RPT-EPIC])

.claude/
  reports-epic/              ← 9 documentos de planificación
    MASTER-PLAN.md           ← Orchestración general, mapa de fases, gates
    phase-0-cleanup.md       ← §26 completo + pasos de borrado seguro
    phase-1-foundation.md    ← §3+§4+§14+§21 — schema Prisma, estructura, Casbin
    phase-2-engine.md        ← §5+§7.3+§8 — engines + PKI + fórmulas
    phase-3-canvas.md        ← §6+§17+§18 — editor visual + lineage + preview
    phase-4-data.md          ← §7+§10+§13 — datasources + Report-as-API + público
    phase-5-distribution.md  ← §9+§11+§12 — hooks + suscripciones + broadcasting
    phase-6-advanced.md      ← §15+§16+§19+§20 — marketplace + IA + monitor
    phase-7-integration.md   ← §27+§8.5 — ejemplos beneficiarios + QR verify

  skills/rpt-*/SKILL.md      ← 8 skills invocables con /rpt-0-cleanup .. /rpt-7-integration
Mapa de fases
Fase	Skill	Modelo	Riesgo	Gate
0 Limpieza legacy	/rpt-0-cleanup	Sonnet	🔴	typecheck+test verde
1 Fundamentos DB/estructura	/rpt-1-foundation	Sonnet	🟡	migrate sin errores
2 Motor + PKI + fórmulas	/rpt-2-engine	Opus	🔴	4 test suites + PKI dry-run
3 Editor canvas	/rpt-3-canvas	Opus	🔴	canvasJson save/load + undo/redo
4 Data layer + API	/rpt-4-data	Sonnet	🟡	curl /api/v1/reports/[slug] → 200
5 Distribución	/rpt-5-distribution	Sonnet	🟡	broadcasting 3 destinatarios completa
6 Avanzadas	/rpt-6-advanced	Sonnet	🟢	marketplace + IA + monitor OK
7 Integración beneficiarios	/rpt-7-integration	Sonnet	🟢	3 PDFs generados + QR verificado
Sub-agentes definidos (conversaciones separadas para Fases 2 y 3)
Fase 2: rpt-sub-frontend-engine, rpt-sub-backend-engine, rpt-sub-pki, rpt-sub-formula

Fase 3: rpt-sub-canvas-core, rpt-sub-canvas-elements, rpt-sub-canvas-ui

Para borrar todo cuando termine

# Encontrar todos los artefactos:
grep -r "\[RPT-EPIC\]" .claude/ -l

# Borrar:
rm -rf .claude/reports-epic/
rm -rf .claude/skills/rpt-0-cleanup/ .claude/skills/rpt-1-foundation/ \
        .claude/skills/rpt-2-engine/ .claude/skills/rpt-3-canvas/ \
        .claude/skills/rpt-4-data/ .claude/skills/rpt-5-distribution/ \
        .claude/skills/rpt-6-advanced/ .claude/skills/rpt-7-integration/
Para empezar ahora

/rpt-0-cleanup   ← Arranca la Fase 0 (limpieza legacy, desde §26)