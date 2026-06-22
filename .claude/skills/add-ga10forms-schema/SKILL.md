---
name: add-ga10forms-schema
description: "Use when designing or migrating a Ga10Forms runtime schema for a new entity (`FormField[]`) or amending an existing one. Triggers on 'new Ga10Forms schema for X', 'add a form definition for entity Y', 'migrate form fields', 'extend the forms engine schema'. Specific to Gallium: authoring lives in `fe_workbench_form` (`packages/shared/src/types/form-engine.ts`), runtime lives in `form_definition.fields` (`packages/shared/src/types/forms.ts`); the publish pipeline lowers authoring to runtime via `lowerSchema()`."
---

# Add Ga10Forms Schema

## When to Use

- Adding a new form-driven entity (form fills into `beneficiary`, `office`, etc.).
- Adding or changing fields on an existing `fe_workbench_form` schema.
- Migrating runtime form definitions when a field type changes (e.g. `text` → `textarea`).
- Skip this skill when you only need to *render* a form — that is a separate authoring workbench task.

## Inputs

- Target Prisma model (e.g. `beneficiary`).
- Field list with types from `FieldType` (`packages/shared/src/types/forms.ts:19`).
- Validation rules (required, regex, min/max, cross-field).
- i18n languages (the project ships 7: en/es/fr/de/it/pt/ar).

## Output

- New `fe_workbench_form` schema (the authoring source of truth).
- A `form_definition` row produced by `publish.service.ts` (runtime).
- Server service at `apps/web/src/server/services/forms/<entity>.service.ts` with `get<Entity>Schema()` + `validate<Entity>(data)`.
- Optional seed at `apps/web/prisma/seed-form-engine.ts` (preferred) or in `apps/web/prisma/seed.ts` `SAMPLE_FORMS`.
- Zod response schema builder usage from `@ga10/shared` (`buildResponseSchema`).
- New i18n keys under `forms.fields.<entity>.<name>` + `<entity>.placeholders.<name>`.

## Workflow

1. **Identify fields** — list each field with: `key`, `type` (from `FieldType`), `required`, validators, `labelKey`, `helpKey`, `placeholderKey`, `catalogCode` (if select/multiselect), `pdf.hidden` (for PDF export).
2. **Authoring schema** — edit `fe_workbench_form.schema` (`packages/shared/src/types/form-engine.ts`). The authoring element shape is `FieldElement`; each leaf has `key`, `type`, `translations: { [locale]: { label, helpText } }`, `validators`, `settings`, optional `catalogCode`. Use ONLY the 14 authoring types in `lower-schema.ts:29` (`text`, `textarea`, `number`, `select`, `multiselect`, `radio`, `checkbox`, `datetime`, `rating`, `upload`, `editor`, `message`, `map`, `slider`, `autocomplete`, `masked-text`, `select-input`, `multiple-upload`, `time`, `calculate`, `hidden`). Map via `lowerSchema()` to runtime `FormField` (see `packages/shared/src/forms/lower-schema.ts`).
3. **Type safety** — if you need a new authoring type, STOP and use the `new-field-type` skill. Never invent a type without a registry entry.
4. **Response validation** — use the shared builder:
   ```ts
   import { buildResponseSchema } from '@ga10/shared';
   export function <entity>ResponseSchema(fields: FormField[]) { return buildResponseSchema(fields); }
   ```
   The renderer wires `zodResolver(buildResponseSchema(inputFields))` in `Ga10FormsRenderer.tsx`; the server re-validates with the same builder in `form-engine/submit.service.ts`. Never trust client validation alone.
5. **Server service** — `apps/web/src/server/services/forms/<entity>.service.ts`:
   ```ts
   import { buildResponseSchema, type FormField } from '@ga10/shared';
   export async function get<Entity>Schema(): Promise<FormField[]> { /* fetch from form_definition */ }
   export async function validate<Entity>(data: Record<string, unknown>) {
     const fields = await get<Entity>Schema();
     return buildResponseSchema(fields).safeParse(data);
   }
   ```
   Co-locate with other form-engine services under `apps/web/src/server/services/form-engine/` ONLY if it is part of the publish/submit/draft pipeline. Standalone per-entity schemas go in `services/forms/<entity>.service.ts`.
6. **Seed (optional)** — append to `apps/web/prisma/seed-form-engine.ts` (workbench form row) and to `apps/web/prisma/seed.ts` `SAMPLE_FORMS` (runtime `form_definition` row). Re-running seed must be idempotent (`upsert` by `slug` or `uid`).
7. **i18n** — add keys under `forms.fields.<entity>.<fieldKey>` and `forms.placeholders.<entity>.<fieldKey>` in `apps/web/messages/en.json`. Run `pnpm db:seed-i18n` to mirror into `translation_*` DB tables for runtime lookup. Always translate all 7 locales.
8. **Render** — no hand-rolled form. Always use the engine: `<Ga10Form fields={...} onSubmit={...} />` from `@/components/forms`. Server-side export uses `FormResponsePdf` from `@/components/forms/pdf/`.
9. **Tests** — add `*.test.ts` next to the service (Vitest, mocked Prisma). For runtime round-trip, see `apps/web/src/components/forms/Ga10Form.test.tsx` as a model.

## Project Conventions

- **Authoring → runtime** — the engine's `lowerSchema()` (`packages/shared/src/forms/lower-schema.ts`) is the SINGLE translator between the two worlds. Do not bypass it with a hand-rolled mapper.
- **`uid` is stable identity** — 8-char hex (XOR checksum) per `form-engine/AGENTS.md`. `slug == uid` for runtime form lookups.
- **Field types live in `packages/shared/src/types/forms.ts`** — never invent one locally.
- **`field.label` is already translated by the caller** — never call `useTranslations` inside a field component. Renderer chrome (submit button, validation summary) uses `useTranslations('forms.renderer')`.
- **Render modes** — `form | view | card | table | print | summary`. The renderer picks the right `viewComponent` from `apps/web/src/components/forms/registry.ts`.
- **Cross-field rules** — use `form-engine/cross-field.ts` (`gte` / `sum-equals` / `required-if`); do not write ad-hoc validators in field components.
- **PDF export** — `field.pdf.hidden` controls whether the field appears in the printed PDF (`FormResponsePdf.tsx`).
- **No `any`** — types from `@ga10/shared`.

## Reference

- Engine overview: `apps/web/src/components/forms/AGENTS.md`.
- Authoring type: `packages/shared/src/types/form-engine.ts` (`FieldElement`, `LeafField`).
- Runtime type: `packages/shared/src/types/forms.ts` (`FormField`, `FieldType`).
- Lowering: `packages/shared/src/forms/lower-schema.ts`.
- Response schema builder: `packages/shared/src/types/forms-zod.ts` (`buildResponseSchema`).
- Renderer: `apps/web/src/components/forms/Ga10FormsRenderer.tsx`.
- Registry: `apps/web/src/components/forms/registry.ts`.
- Publish pipeline: `apps/web/src/server/services/form-engine/publish.service.ts`.
- Submit pipeline: `apps/web/src/server/services/form-engine/submit.service.ts`.
- PDF layout: `apps/web/src/components/forms/pdf/FormResponsePdf.tsx`.
- Adding a new field type: `.claude/skills/new-field-type/SKILL.md`.
- Architecture: `docs/adr/012-form-engine-supersedes-form-builder-v3.md` (proposed; live in `decisions-log.md`).
