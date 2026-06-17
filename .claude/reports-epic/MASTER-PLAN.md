<!-- [RPT-EPIC] TAG: reports-module-rebuild — DELETE THIS ENTIRE .claude/reports-epic/ FOLDER WHEN DONE -->

# MASTER PLAN — Módulo de Reportes Inteligente

> **Identificador de épica:** `reports-module-rebuild`
> **Para borrar todos los artefactos de esta épica:** buscar `[RPT-EPIC]` en `.claude/` y eliminar resultados.
> **Brief fuente:** `brief_modulo_reportes.refined.md` en la raíz del repo (NO modificar).

---

## Resumen ejecutivo

Reconstrucción completa del módulo de reportes de gallium-10. Se **elimina** el módulo actual (legacy) y se **reconstruye** desde cero respetando la infraestructura existente (BullMQ/Redis, Puppeteer en `apps/worker`, S3, provider IA, Casbin, next-intl). El módulo nuevo es un sistema empresarial de reportes con editor visual, generación PDF/DOCX, firma PKI, distribución masiva y API pública.

**Regla de oro:** solo se permiten cambios **aditivos** en módulos ajenos (beneficiaries, forms, auth). Si la reconstrucción "necesita" tocar lógica de otro módulo, replanificar el diseño.

---

## Mapa de fases

| Fase | Nombre | Secciones del brief | Riesgo | Modelo sugerido | Skill |
|------|--------|---------------------|--------|-----------------|-------|
| **0** | Limpieza del módulo legacy | §26.1, §26.2 | 🔴 ALTO (irreversible) | Sonnet | `rpt-0-cleanup` |
| **1** | Fundamentos (DB + estructura) | §3, §4, §14, §21, §25 | 🟡 MEDIO | Sonnet | `rpt-1-foundation` |
| **2** | Motor de generación + PKI | §5, §5.1, §5.2, §7.3, §8 | 🔴 ALTO (complejo) | Opus | `rpt-2-engine` |
| **3** | Editor Canvas | §6, §17, §18 | 🔴 ALTO (UI compleja) | Opus | `rpt-3-canvas` |
| **4** | Data Layer + Report as API | §7, §10, §13, §22 | 🟡 MEDIO | Sonnet | `rpt-4-data` |
| **5** | Distribución (hooks, subs, broadcast) | §9, §11, §12 | 🟡 MEDIO | Sonnet | `rpt-5-distribution` |
| **6** | Características avanzadas | §15, §16, §19, §20 | 🟢 BAJO | Sonnet | `rpt-6-advanced` |
| **7** | Integración beneficiarios + ejemplos | §27, §8.5 | 🟢 BAJO | Sonnet | `rpt-7-integration` |

---

## Dependencias entre fases

```
Fase 0 (Limpieza)
    └── Fase 1 (Fundamentos: schema + estructura)
            ├── Fase 2 (Motor: engine + PKI)          ← Opus, conversación propia
            │       └── Fase 3 (Canvas editor)         ← Opus, conversación propia
            ├── Fase 4 (Data layer)
            │       └── Fase 5 (Distribución)
            └── Fase 6 (Avanzadas) ← puede correr paralelo a 4/5
                        └── Fase 7 (Integración beneficiarios)
```

**Fases 2 y 3 deben ejecutarse en conversaciones separadas** (contexto pesado). Ver §24.3 del brief.

---

## Agentes y sub-agentes necesarios

### Agentes generales (nuevos — todos marcados `[RPT-EPIC]`)

| Agente | Tipo | Fase | Propósito |
|--------|------|------|-----------|
| `rpt-0-cleanup` | skill | 0 | Borrado seguro del módulo legacy |
| `rpt-1-foundation` | skill | 1 | Scaffold DB + estructura + políticas |
| `rpt-2-engine` | skill | 2 | Motor frontend/backend + PKI + fórmulas |
| `rpt-3-canvas` | skill | 3 | Editor visual dnd-kit + elementos + preview |
| `rpt-4-data` | skill | 4 | Datasources + Report-as-API + public reports |
| `rpt-5-distribution` | skill | 5 | Hooks + suscripciones + broadcasting |
| `rpt-6-advanced` | skill | 6 | Marketplace + historial + IA + monitor |
| `rpt-7-integration` | skill | 7 | Ejemplos beneficiarios + verify QR |

### Sub-agentes especializados (Fase 2 — complejidad alta)

| Sub-agente | Skill | Propósito |
|------------|-------|-----------|
| `rpt-sub-frontend-engine` | `rpt-2-engine` | @react-pdf renderer por tipo de elemento |
| `rpt-sub-backend-engine` | `rpt-2-engine` | BullMQ queue + Puppeteer worker job |
| `rpt-sub-pki` | `rpt-2-engine` | Sistema PKI: root-ca, intermediate, signer, verifier |
| `rpt-sub-formula` | `rpt-2-engine` | formula.js wrapper + AI fields |

### Sub-agentes especializados (Fase 3 — UI compleja)

| Sub-agente | Skill | Propósito |
|------------|-------|-----------|
| `rpt-sub-canvas-core` | `rpt-3-canvas` | dnd-kit + estado CanvasState + undo/redo |
| `rpt-sub-canvas-elements` | `rpt-3-canvas` | 10 tipos de elemento + su render component |
| `rpt-sub-canvas-ui` | `rpt-3-canvas` | Toolbar + Properties panel + Layers panel |

---

## Costuras con módulos existentes (§26.2)

Antes de iniciar **Fase 0**, verificar estas costuras:

1. `apps/web/src/app/api/form-engine/analytics/[formId]/route.ts` → ¿importa `src/lib/api/report-designer.ts`?  
   Si sí: extraer lo necesario antes de borrar el client.
2. `apps/web/src/components/AppShell/index.tsx` → 2 entradas de nav que deben actualizarse (no borrarse) en Fase 0.
3. `bug_report` (modelo Prisma) y `bug-report-ai` (queue/job) → NO tocar.

---

## Cómo usar esta épica

```bash
# Para ejecutar una fase, invocar el skill correspondiente en Claude Code:
# /rpt-0-cleanup     → arranca la limpieza
# /rpt-1-foundation  → scaffolding inicial
# etc.

# Para encontrar y borrar todos los artefactos de la épica:
# grep -r "\[RPT-EPIC\]" .claude/ --include="*.md" -l
# Luego borrar: .claude/reports-epic/ y .claude/skills/rpt-*/
```

---

## Gates de calidad (obligatorios entre fases)

- **Fase 0 → 1:** `pnpm typecheck && pnpm test` pasan en verde.
- **Fase 1 → 2:** `pnpm db:migrate` sin errores; `pnpm typecheck` pasa; `pnpm orchestration:generate` actualizado.
- **Fase 2 → 3:** Los 3 engines tienen tests unitarios. PKI init script ejecuta sin error.
- **Fase 3 → 4:** El editor guarda y carga un `canvasJson` de prueba.
- **Fase 4 → 5:** `GET /api/v1/reports/[slug]` retorna 200 con parámetros válidos. **+ `/security-review`** (endpoints públicos + API Key auth).
- **Fase 5 → 6:** Un broadcasting de 3 destinatarios completa y actualiza BD. **+ `/security-review`** (broadcasting + webhook delivery).
- **Fase 6 → 7:** `pnpm typecheck && pnpm test` pasan; rutas de navegación funcionan.
- **Fase 7 → done:** Los 3 reportes de beneficiarios generan PDF sin error manual. **+ `/security-review`** (ruta pública `/verify/[hash]`).

> **`/security-review`** = skill `security-review` del repo. Lo ejecuta `agent.security-review` (Opus 4.7) como indica el orchestration-config en el grupo `P3-verification`.

## Asignación de agentes del proyecto por subtarea

| Subtarea | Agente del orchestration-config | Modelo |
|---|---|---|
| Tipos `packages/shared/src/types/reports.ts` | `agent.contracts` | Opus 4.7 |
| Schema Prisma + migración | `agent.prisma` | Opus 4.7 |
| `apps/web/src/server/reports/**` (engines, PKI, fórmulas) | `agent.services-domain` + (PKI → Opus justificado) | Sonnet/Opus |
| `apps/web/src/server/ai/**` (AI prompts) | `agent.ai-core` | Opus 4.7 |
| `apps/web/src/server/queues/**` | `agent.worker-jobs` | Sonnet |
| `apps/worker/src/jobs/**` | `agent.worker-jobs` | Sonnet |
| `apps/web/src/app/api/**` | `agent.api-routes` | Sonnet |
| `apps/web/src/app/(dashboard)/reports/**` | `agent.pages` | Sonnet |
| `apps/web/src/components/reports/**` | `agent.components-feature` | Sonnet |
| `messages/*.json` (i18n) | `agent.i18n` | Haiku |
| `.env.example` | `agent.infra-ops` | Haiku |
| Seguridad post-cambio | `agent.security-review` | Opus 4.7 |
