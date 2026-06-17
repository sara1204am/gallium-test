# Subscription Wizard — UX & Functional Design

**Date:** 2026-06-01
**Status:** Approved (functional design). Implementation = wizard UI only. Scheduled execution (the web/worker boundary) is a SEPARATE later phase, explicitly out of scope here.

## Context

`reports/subscriptions/new` lets a user configure a scheduled report. The template
(e.g. "Ficha del Beneficiario") declares its inputs as **report-level** `parameters`
(`template.parameters: ParameterDef[]`), not on the datasource. The current wizard
ignored these and derived "clave" options from output columns, letting users pick
keys that aren't real parameters. This redesign rebuilds the param step from the
declared metadata and adds inline validation against real data before saving.

## Agreed premises

- **One datasource per report.** No multi-datasource handling.
- **Metadata-driven.** The wizard renders from `template.parameters` + per-param
  `widget`/`source` hints. No report-specific logic. A brand-new report with unknown
  params must work with zero wizard changes.
- **Extensible over specific.** Beneficiario is just the first example, not special-cased.
- Params can grow and appear in future reports.

## Wizard structure — 5 steps

| # | Step | Gate to advance |
|---|------|-----------------|
| 1 | Reporte (select template; show description + "what it needs" chips) | template chosen |
| 2 | **Parámetros + Prueba** (guided controls + inline preview/validation) | fresh successful test (≥1 row) |
| 3 | Programación (frequency presets + cron, timezone, time) | valid cron |
| 4 | Entrega (email / webhook) | channel complete |
| 5 | Confirmar (name + human-readable summary) | — (creates) |

## Step 2 — Parámetros + Prueba (the core)

Two zones: controls on top, a result/test panel below.

**Per-field validation** is local & instant (required, type, enum membership) — reuses
`buildParamsValidator` semantics. No network.

**Data test** is the only networked validation. It calls the existing
`POST /api/reports/datasources/preview` with the template's single datasource descriptor
+ resolved params, under the current user's RLS.

Test panel states:
- **Incompleto** → "Completá los requeridos para probar." (Continuar disabled)
- **Probando** → spinner
- **✓ Con datos** → shows real result (1 card or "N rows" + first rows) → Continuar enabled
- **∅ Sin datos / error** → explains, Continuar disabled

Fluidity rules:
1. **Auto-test on complete** — fires (debounce ~500ms) when all required params are valid.
   Because controls are guided, "complete" = a discrete choice, so it feels instant.
2. **Stale invalidation** — editing a param after a passing test dims the panel and
   disables Continuar until re-tested. A manual "Probar de nuevo" button is available.

## Guided controls — mapping from ParameterDef

| Type / semantics | Control |
|------------------|---------|
| `enum` | Dropdown (strict, from `options`) |
| `boolean` | Switch |
| `number` | InputNumber |
| `date` | Two modes: **Dinámica** (dropdown of human-labeled expressions → stores the token e.g. `inicio_mes_anterior`) — default; **Fija** (Calendar → stores ISO) |
| `string` generic | Text input (+ optional sampleData suggestions) |
| `string` entity reference | **Entity search** autocomplete (search by name, store id) |

## Extensibility backbone — two declarative registries

**1. Control registry** — maps `widget` (fallback `type`) → React control. New control =
one registry entry; wizard untouched.

**2. Entity-source registry** — maps a `source` key → a known internal endpoint config,
so entity references never couple the wizard to a specific case and templates cannot
point pickers at arbitrary URLs:

```ts
entitySources = {
  beneficiary: {
    url: '/api/beneficiaries', searchParam: 'search',
    valueField: 'id', labelTemplate: '{firstName} {lastName} — {office.name}',
  },
  // add future entities here (office, ...) — no wizard changes
}
```

A param declares the reference **by name**:

```ts
{ name: 'id', type: 'string', required: true, label: 'Beneficiario',
  widget: 'entity', source: 'beneficiary' }
```

## ParameterDef extension (camino A, approved)

Add optional, backward-compatible fields to `@ga10/shared` `ParameterDef`:
- `widget?: 'auto' | 'text' | 'number' | 'boolean' | 'enum' | 'date' | 'entity'`
- `source?: string` — entity-source registry key (only meaningful when `widget: 'entity'`)

Degradation: no `widget` → control chosen by `type`; `widget: 'entity'` with unknown/missing
`source` → falls back to text input + preview validation.

## Avoiding internal IDs / technical params

- Human label always (`ParameterDef.label`), never `name`.
- References → entity search: shows name, stores canonical id.
- Dates → natural language ("El mes pasado"), stores the dynamic token.
- No free keys: step 2 is built from declared params, so invalid keys are impossible.
- Preview is the safety net: stale/wrong values surface as "0 datos".

## What gets saved

Only what's needed to re-run; nothing resolved:

```jsonc
{
  "name": "Ficha mensual de María",
  "templateId": "...",
  "params": { "<datasourceId>": { "id": "abc-123" } },  // canonical id, not the display name
  "cronExpr": "0 9 1 * *",
  "timezone": "America/La_Paz",
  "delivery": { "channel": "email", "email": "jefe@ong.org" }
}
```

Rules:
- Entity references store the **canonical id** (not the displayed label).
- Dynamic dates store the **token** (`inicio_mes_anterior`), not a resolved date, so each run re-evaluates.
- No resolved rows / generated data.

Matches the current `POST /api/reports/subscriptions` schema (params = `Record<dsId, Record<param, value>>`).

## Out of scope (separate phase)

Scheduled execution at cron fire time currently runs in `apps/worker` and cannot import
`resolveDatasource` (web-only). Fixing that to re-resolve real data (instead of passing
params as data) is a **separate** decision (HTTP delegation vs relocate consumer vs shared
package). This design does not depend on it; the wizard is fully implementable web-side today.

## Reused existing code

- `GET /api/reports/templates/[id]` — returns `parameters` + `datasources` (parameters added).
- `POST /api/reports/datasources/preview` — runs real query with RLS (designer Live Preview).
- `GET /api/beneficiaries?search=` — beneficiary search (first entity source).
- `POST /api/reports/subscriptions` — stores params only.
- `buildParamsValidator` — per-field validation semantics.
