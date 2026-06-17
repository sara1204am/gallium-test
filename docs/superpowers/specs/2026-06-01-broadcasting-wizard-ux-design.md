# Broadcasting Wizard — Functional & UX Design

**Date:** 2026-06-01
**Status:** Functional design for review. No implementation yet.
**Reference:** Builds on the Subscriptions wizard redesign (`2026-06-01-subscription-wizard-ux-design.md`) and its shipped components.

## Locked decisions (validated 2026-06-01)

1. **`perRecipient` is declared by the template**, not asked of the user. It's a report-design
   decision. The wizard reads it and guides accordingly — no ambiguous per-broadcast technical choices.
2. **Filter-based mass selection ("add all that match") is in the initial design** (not a 2nd iteration).
   Evidence: 2 of 3 seed reports (Ficha, Constancia) are per-beneficiary documents — the primary
   broadcast case — and the platform manages beneficiaries at scale (cursor pagination, filters). Typing
   or search-adding hundreds is unusable. Requires a server-side recipient-resolution endpoint
   (RLS-scoped) and the create endpoint accepting a filter spec OR an explicit list. Search-and-add
   remains as a complement for small ad-hoc additions/exclusions.
3. **Step order: Reporte → Destinatarios → Parámetros+Prueba → Entrega → Confirmar.** Recipients precede
   params because the sample preview needs a recipient to fill the `perRecipient` binding, and "to whom"
   is broadcasting's primary decision. The Parámetros step is adaptive: no shared params → it's a pure
   sample-preview confirmation; shared params present → it shows guided controls + the sample preview.
4. Beneficiaries always have an email, so email-coverage warnings matter mainly for manual/CSV audiences.

## Goal

Make Broadcasting usable by non-technical users, minimize configuration errors, reuse the
successful Subscriptions patterns, and stay metadata-driven so new reports/params need no UI changes.

---

## 1. What Broadcasting does today

Broadcasting generates the **same template once per recipient**, each with its own params, and
delivers by email/webhook in parallel (BullMQ, one job per recipient).

- Wizard `BroadcastingWizard.tsx` — 4 steps: (0) Template + delivery channel/subject, (1) per-datasource
  params, (2) recipients (manual rows or CSV), (3) confirm.
- `POST /api/reports/broadcasting` stores `sharedParams` (ParamsMap), `delivery`, and a
  `BroadcastRecipient[]` (each `externalId`, `name`, `email?`, `extraParams?`). Admin-only, rate-limited.
- `broadcaster.startBroadcast()` enqueues one `report-broadcast` job per recipient, merging
  `sharedParams + recipient.extraParams + externalId` and delivering the generated PDF.

## 2. Friction points & configuration-error risks (vs the 7 principles)

| # | Principle | Current Broadcasting | Verdict |
|---|-----------|----------------------|---------|
| 1 | Never expose internal IDs | Recipient form requires typing `externalId` by hand; params step uses free key/value with output-column keys | ❌ Violated hard |
| 2 | Params from template metadata | Step 1 reads `ds.params` (usually empty) → free key/value; ignores `template.parameters` | ❌ Violated (pre-fix Subscriptions state) |
| 3 | Guided controls | All `InputText`; no enum/date/entity controls | ❌ Violated |
| 4 | Early validation | `canAdvance` only checks templateId + recipients.length>0; no data/param validation | ❌ Violated |
| 5 | Preview / confirm impact | Confirm step shows counts only; no data preview, no email-coverage check | ❌ Violated |
| 6 | Metadata-driven UI | Hardcoded per-datasource sections | ❌ Violated |
| 7 | Understandable to a newcomer | "externalId", free key/value, CSV with magic columns | ❌ Violated |

**Concrete config-error risks today:**
- User types an `externalId` that isn't a real entity id → report generates with wrong/empty data, discovered only after the mass send.
- Param keys typed free-form (typos, wrong key) → silently ignored by the query.
- CSV must contain exactly `externalId,name,email` (+ magic extra columns mapped to params the user must know) → easy to get wrong; failures surface per-recipient after launch.
- Email channel selected but many recipients lack an email → silent partial delivery.
- 10 000-recipient cap with no early feedback on how many will actually resolve/deliver.

## 3. Comparison with the final Subscriptions flow

Subscriptions ended at: **Reporte → Parámetros+Prueba (guided controls, inline data validation gate) →
Programación → Entrega → Confirmar**, fully metadata-driven, storing only re-runnable params.

Broadcasting's params step is **exactly the pre-fix Subscriptions state** (free key/value from output
columns). The single biggest *additional* concept Broadcasting has is **recipients** — and that is also
where its worst friction lives (manual IDs).

## 4. The central insight: recipient selection IS per-recipient parameterization

For an entity report (e.g. *Ficha del Beneficiario*), each recipient **is** the entity the report is
about. Selecting "María Gómez" should simultaneously:
- create a recipient (externalId = `beneficiary.id`, name = "María Gómez", email = her email), AND
- set the report's per-recipient param (`id`) = `beneficiary.id`.

So recipient selection and per-recipient params are the same act. This lets us **reuse the entity-source
registry** (built for Subscriptions) for **bulk recipient selection**, and eliminates manual IDs entirely
for the common case.

**Metadata to add (small, optional, backward-compatible):**
- `ParameterDef.perRecipient?: boolean` — marks the param whose value comes from each recipient (not a
  single shared value). For the ficha: `{ name:'id', widget:'entity', source:'beneficiary', perRecipient:true }`.
- `EntitySource.emailField?: string` and `nameTemplate` (reuse `labelTemplate`) — so a selected entity
  maps to recipient contact info. Optional `filters` describing filterable fields for bulk selection.

With this, the wizard derives everything from metadata:
- The per-recipient param + its entity source → drives recipient selection.
- All other params → shared.
- No `perRecipient` entity param (e.g. a generic report to an external list) → fall back to manual/CSV
  recipients and treat all params as shared.

---

## 5. Proposed optimized flow (5 steps)

| # | Step | Purpose | Gate |
|---|------|---------|------|
| 1 | **Reporte** | Pick template; show description + what it needs; detect recipient-binding param | template chosen |
| 2 | **Destinatarios** | Select recipients (entity filter/search **or** manual/CSV); live count + email coverage | ≥1 recipient; coverage acceptable |
| 3 | **Parámetros compartidos + Prueba** | Guided controls for non-per-recipient params + inline data test for a **sample** recipient | sample test returns data |
| 4 | **Entrega** | Channel (email/webhook/both), subject, webhook URL; coverage warning | channel valid |
| 5 | **Confirmar** | Name + human-readable summary; launch | — (creates + starts) |

Recipients come **before** params because the inline preview (step 3) needs a sample recipient to fill
the per-recipient param.

### Textual mockups

**Step 1 — Reporte**
```
Reporte a enviar
  [ Ficha del Beneficiario        ▾ ]
  Ficha individual con datos personales e inscripción.
  Chips:  [ 1 reporte por: Beneficiario ]  [ Fuente: datos internos (tus oficinas) ]
```

**Step 2 — Destinatarios** (entity mode, when a perRecipient entity param exists)
```
¿A quiénes se les envía?  (Beneficiarios)
  ( • ) Seleccionar del sistema      ( ) Lista manual / CSV

  Filtros:  Estado [ Activo ▾ ]   Oficina [ La Paz ▾ ]   Buscar [ Mar… ]
  [ + Agregar seleccionados ]     o     [ Agregar TODOS los que cumplen el filtro (523) ]

  Seleccionados: 523
  ┌───────────────────────────────────────────────┐
  │ María Gómez      maria@…       La Paz          │
  │ Juan Pérez       (sin email)   La Paz   ⚠      │
  │ … +521                                          │
  └───────────────────────────────────────────────┘
  ✉ 510 con email · ⚠ 13 sin email (se omitirán en envío por email)
```

**Step 2 — Destinatarios** (manual/CSV mode, for non-entity reports)
```
( ) Seleccionar del sistema      ( • ) Lista manual / CSV
  [ Subir CSV ]   columnas: nombre, email (+ columnas de parámetros si aplica)
  Vista previa: 3 filas · ✓ columnas válidas
```

**Step 3 — Parámetros compartidos + Prueba**
```
Parámetros (iguales para todos)
  Periodo   [ El mes pasado ▾ ]            ← solo params NO por-destinatario
  (El parámetro "Beneficiario" se completa con cada destinatario.)

  ┌ Prueba con un destinatario de muestra (María Gómez) ──────────┐
  │ ✓ Datos encontrados                                            │
  │   María Gómez · maria@… · Activo · La Paz                      │
  └───────────────────────────────────────────────────────────────┘
  [ Continuar ]  (habilitado solo si la muestra devuelve datos)
```

**Step 4 — Entrega**
```
Canal   [ Email ▾ ]
Asunto  [ Tu ficha de beneficiario ]
⚠ 13 de 523 destinatarios no tienen email y serán omitidos.
```

**Step 5 — Confirmar**
```
Nombre  [ Fichas mensuales — junio ]
Resumen:
  • Reporte: Ficha del Beneficiario
  • Se generará para 523 beneficiarios
  • Envío: Email → 510 destinatarios (13 sin email, omitidos)
  [ Lanzar envío ]
```

## 6. Validations

- **Step 1:** template selected and published.
- **Step 2:** ≥1 recipient. Per channel: compute email coverage; block if **zero** deliverable
  recipients for the chosen channel; warn (don't block) on partial coverage. Dedupe by externalId.
- **Step 3:** per-field validation (reuse `validateParam`); **inline data test** for the sample
  recipient must return ≥1 row (reuse `/api/reports/datasources/preview`); re-test on edit (reuse the
  stale-invalidation pattern). Recipient-binding param shown read-only ("por destinatario").
- **Step 4:** email → subject required-ish (default provided); webhook/both → valid https URL
  (anti-SSRF already enforced server-side at delivery).
- **Step 5:** name optional (defaulted). Final confirm reiterates counts.

## 7. Preview strategy

Cannot resolve 10 000 reports up front. Instead:
- **Recipient preview:** live count + first N names + email-coverage badge (from the selection).
- **Data preview (sample):** run the SAME `resolveDatasource` path via `/api/reports/datasources/preview`
  for **one** sample recipient (first selected), injecting `{...sharedParams, [bindingParam]: sampleId}`.
  Confirms "the report can actually produce data for a recipient" before the mass send. This is the
  broadcasting analogue of the Subscriptions gate.
- **Impact summary (step 5):** "N reports, M emails (K skipped)". No hidden truncation — if a cap or
  filter limits the set, state it.

## 8. Recipient-selection strategy

Two modes, chosen by metadata:

**A. Entity selection (default when a `perRecipient` entity param exists).** Reuse the entity-source
registry. Provide:
- **Search-and-add** (small sets): same autocomplete as the entity control, multi-add.
- **Filter-and-add-all** (large sets): expose the entity endpoint's filters (e.g. beneficiaries:
  status, office, search) and "add all matching (count)". For large sets, send a **filter spec** to the
  server to resolve recipients server-side (avoids shipping 10k ids from the client) — small backend
  addition. Each resolved entity → recipient `{ externalId:id, name, email }` + binding param = id.

**B. Manual / CSV (fallback, for non-entity reports or external audiences).** Reuse `RecipientImport`,
but improve: required columns become `name`,`email` (drop mandatory `externalId`; auto-generate if
absent), and if the report has per-recipient params, the CSV maps named columns → those params with a
visible "expected columns" hint. Validate columns before accept (already partially done).

RLS: entity search already filters to the user's offices (consistent with Subscriptions), so users only
broadcast to entities they can see.

## 9. Reuse vs broadcasting-specific

**Reuse directly (already shipped for Subscriptions):**
- `ParameterDef` (+`widget`/`source`) — extend with `perRecipient?`.
- `param-controls.ts` (`resolveControlKind`, `validateParam`, `allParamsValid`).
- `entity-sources.ts` (`getEntitySource`, `formatEntityLabel`, `searchEntity`) — extend with `emailField`
  + bulk/filter helpers.
- `preview-request.ts` (`buildPreviewRequest`) + `/api/reports/datasources/preview`.
- `controls/ParamControl.tsx` + `EntityParamControl` + `DateParamControl` (shared-params step).
- The inline-test + gate pattern from `ParamsStep.tsx` (extract a shared `useReportDataTest` hook).
- The 5-step wizard chrome + i18n approach.

**Broadcasting-specific (new design):**
- `RecipientStep` — entity filter/search multi-select + manual/CSV tabs; live count + email coverage.
- Recipient → contact/param mapping derived from the entity source + `perRecipient` param.
- Email-coverage validation and the impact summary.
- Sample-recipient preview (binding param injected) vs Subscriptions' single-target preview.
- Optional server-side recipient resolution from a filter spec (backend touchpoint).
- `perRecipient` metadata flag.

## 10. Risks & edge cases

- **Recipients without email (email channel):** warn + count; skip them; never silently "succeed".
- **Large sets (≤10k):** never resolve all client-side; sample preview; resolve filter server-side.
- **Stale/deleted entity id:** binding id may not resolve at generation → per-recipient failure (visible
  in progress). Sample preview + RLS reduce but can't eliminate.
- **Manual recipients on an entity-bound report:** the user must supply the binding value per row → guide
  with explicit expected columns; warn that ids must be valid.
- **Multiple `perRecipient` entity params (ambiguous):** ask the user "¿un reporte por cada…?" to pick.
- **Mixed modes:** one recipient mode per broadcast (entity OR manual), to keep mapping unambiguous.
- **Duplicates:** dedupe by externalId before create.
- **Admin-only + rate limit (5/h):** keep; surface clearly if hit.

## 11. Out of scope (separate phase) — execution boundary

Same as Subscriptions: today `broadcaster.startBroadcast` builds `resolvedData[dsId] = [{...params}]`
(params passed as **data**) and the worker never calls `resolveDatasource`. So a broadcast renders the
param values, not real queried data — identical latent bug. Fixing it (run `resolveDatasource` per
recipient at generation, with correct RLS user) is the **execution-phase** decision (HTTP / move
consumer / shared package), deliberately not part of this UX design.
