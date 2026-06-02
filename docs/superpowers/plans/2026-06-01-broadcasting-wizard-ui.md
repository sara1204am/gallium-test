# Broadcasting Wizard UI Implementation Plan

> **For agentic workers:** implement task-by-task; each task = failing test → implement → pass → commit. Steps use `- [ ]`.

**Goal:** Rebuild the Broadcasting wizard to be metadata-driven and non-technical-friendly: recipients selected from the system (entity filter + search), per-recipient param bound via template metadata, guided shared-param controls, inline sample-preview validation, email-coverage feedback. Reuses the Subscriptions components.

**Spec:** `docs/superpowers/specs/2026-06-01-broadcasting-wizard-ux-design.md` (locked decisions there).

**Out of scope:** execution boundary (the broadcaster/worker still pass params as data — separate phase).

## Step order (5 steps)
Reporte → **Destinatarios** → **Parámetros+Prueba** (adaptive) → Entrega → Confirmar.

## File structure
| File | Responsibility |
|------|----------------|
| `packages/shared/src/types/reports.ts` | (modify) `ParameterDef.perRecipient?: boolean` |
| `apps/web/src/components/reports/subscription/entity-sources.ts` | (modify) add `emailField?`; beneficiary → `email` |
| `apps/web/src/components/reports/broadcasting/recipient-binding.ts` | (new) find perRecipient param + map entity row → recipient + binding value |
| `apps/web/src/components/reports/broadcasting/RecipientStep.tsx` | (new) entity filter+search multi-select / manual+CSV tabs; count + email coverage |
| `apps/web/src/components/reports/broadcasting/BroadcastParamsStep.tsx` | (new) shared-param controls + sample preview (reuses ParamControl + preview) |
| `apps/web/src/components/reports/broadcasting/BroadcastingWizard.tsx` | (rewrite) 5 steps, metadata-driven |
| `apps/web/src/app/api/reports/broadcasting/route.ts` | (modify) accept `recipientSource` filter spec; resolve server-side with RLS |
| `apps/web/messages/*.json` | (modify) new keys |
| `apps/web/prisma/seed.ts` | (modify) ficha/constancia `idParam` → `perRecipient: true` |

## Reuse (already shipped, do NOT rebuild)
`ParameterDef`(+widget/source), `param-controls.ts`, `entity-sources.ts`, `preview-request.ts`,
`controls/ParamControl.tsx` (+Entity/Date controls). For the sample preview, reuse the
`/api/reports/datasources/preview` call pattern from `ParamsStep.tsx`.

---

## Task 1 — `perRecipient` on ParameterDef
Modify `packages/shared/src/types/reports.ts`: add to `ParameterDef`:
```ts
  // Broadcasting: this param's value comes from each recipient (not a shared value).
  perRecipient?: boolean;
```
Verify web `tsc`. Commit `feat(reports): add perRecipient hint to ParameterDef`.

## Task 2 — `EntitySource.emailField`
Modify `entity-sources.ts`: add `emailField?: string` to `EntitySource`; set `email` on the beneficiary
entry. Add test asserting `getEntitySource('beneficiary')?.emailField === 'email'`. Commit.

## Task 3 — recipient-binding helpers (TDD)
Create `recipient-binding.ts`:
```ts
import type { ParameterDef } from '@ga10/shared';
import { type EntitySource, formatEntityLabel } from '../subscription/entity-sources';

export interface MappedRecipient { externalId: string; name: string; email?: string; binding: Record<string,string>; }

// The single param a template binds per recipient (or null).
export function recipientBindingParam(params: ParameterDef[]): ParameterDef | null {
  return params.find((p) => p.perRecipient) ?? null;
}

// Map an entity row → recipient contact + the binding param value.
export function mapEntityToRecipient(
  row: Record<string, unknown>, source: EntitySource, bindingParam: ParameterDef,
): MappedRecipient {
  const id = String(row[source.valueField] ?? '');
  return {
    externalId: id,
    name: formatEntityLabel(source.labelTemplate, row),
    email: source.emailField ? (row[source.emailField] != null ? String(row[source.emailField]) : undefined) : undefined,
    binding: { [bindingParam.name]: id },
  };
}
```
Tests: `recipientBindingParam` finds the flagged param / returns null; `mapEntityToRecipient` maps id/name/email/binding. Commit.

## Task 4 — backend: resolve recipients from a filter spec
Modify `apps/web/src/app/api/reports/broadcasting/route.ts` POST schema to also accept:
```ts
recipientSource: z.object({
  source: z.string(),                 // entity-source key, e.g. 'beneficiary'
  filters: z.record(z.unknown()).default({}),
  bindingParam: z.string(),           // param name to set per recipient
}).optional(),
```
Make `recipients` optional when `recipientSource` is present (refine: exactly one of the two).
When `recipientSource` is present: resolve server-side using the matching service. For
`source==='beneficiary'`, page `listBeneficiariesService(ctx, { filters, limit:100, cursor })` until
exhausted or 10 000 cap; map each row → `{ externalId:id, name:`${firstName} ${lastName}`, email,
extraParams: { [bindingParam]: id } }`. Persist as today. Keep admin-only + rate limit.
- Add a small server-side source registry `{ beneficiary: listBeneficiariesService }` so new entities
  are one entry. Reject unknown source.
Test the resolution mapping (unit) where feasible; otherwise document manual verification.
Commit `feat(reports): resolve broadcast recipients from an entity filter spec`.

## Task 5 — RecipientStep.tsx
Entity mode (when bindingParam + entity source exist): filter controls derived from the source +
search box; a "Add all matching (N)" using `/api/beneficiaries?...&limit=1` to read `total`, plus a
selected list with search-and-add and email-coverage badge. Output to the wizard either an explicit
selected list or a `recipientSource` filter spec (for "add all"). Manual/CSV mode: reuse
`RecipientImport` (name,email; auto externalId). Light RTL smoke test. Commit.

## Task 6 — BroadcastParamsStep.tsx
Adaptive: render guided controls (reuse `ParamControl`) for the **non-perRecipient** params; always run
the sample preview via `/api/reports/datasources/preview` injecting `{...shared, [binding]: sampleId}`
from the first recipient; gate on data. Reuse the test/gate logic from `ParamsStep.tsx` (extract a shared
helper if clean). Commit.

## Task 7 — Rewrite BroadcastingWizard.tsx (5 steps)
Steps: Reporte (template + show "1 report per <binding label>") → RecipientStep → BroadcastParamsStep →
Entrega (channel/subject/webhook + coverage warning) → Confirmar (human summary + counts). Remove old
`DsParamSection`/`FreeKvRows`. Build the create payload with either `recipients` or `recipientSource`.
Commit.

## Task 8 — i18n keys (en + es real; `pnpm i18n:sync`)
Add `reports.broadcasting.wizard.*` keys for the new UI (step labels, recipient modes, coverage,
sample-preview, summary). Commit.

## Task 9 — seed
`idParam` (ficha/constancia) → add `perRecipient: true` (already `widget:'entity', source:'beneficiary'`).
Note: seed.ts has pre-existing uncommitted changes — apply, confirm commit strategy with user. Commit/skip.

## Task 10 — verify + consolidated review
`tsc`, `biome`, `vitest` on the broadcasting dir; manual smoke; final review of the diff.

## Verification
- `cd apps/web && npx vitest run src/components/reports/broadcasting` → green.
- `npx tsc --noEmit -p tsconfig.json` → no new errors.
- Manual `/reports/broadcasting/new`: pick Constancia → step 2 lets you filter beneficiaries and "add all
  (N)"; step 3 shows a sample preview; step 4 shows email coverage; confirm shows "N reports → M emails".
