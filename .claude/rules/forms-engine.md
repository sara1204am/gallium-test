---
paths:
  - "apps/web/src/components/forms/**/*.ts"
  - "apps/web/src/components/forms/**/*.tsx"
  - "apps/web/src/app/**/_schema.ts"
  - "apps/web/src/app/**/_schema.tsx"
---

# Form Engine Rules

- Read `apps/web/src/components/forms/AGENTS.md` first when editing forms.
- Ga10Forms uses React Hook Form + Zod. Never raw form state.
- Field components use `<Controller>` from react-hook-form.
- Each field file exports ONE component (named export). File name = component name.
- `Ga10Forms.tsx` is the main renderer. Field registry in `registry.ts` (Map<FieldType, Component>).
- Catalogs come from props (resolved by `CatalogGraphEngine` at the `Ga10Forms` level).
- All visible text uses `useTranslations()` (next-intl).
- Support RTL: use PrimeReact's `pt` property for RTL-aware styling.
- `useAIAutoSuggest` is integrated by default in text, textarea, and select fields.
- Schema format: `FormField` (simplified, no `parentKey` — use `dependsOn[]`).

## Field Component Interface

```typescript
interface FieldComponentProps {
  field: FormField;
  control: Control<Record<string, unknown>>;
  errors: FieldErrors;
  disabled?: boolean;
  catalogs?: Record<string, CatalogItem[]>;
}
```

## Validators

- Zod schemas are derived from the form schema by `buildZodSchema(fields)` (in `Ga10Forms`).
- Custom validators (regex, async) go in `validators/` registry.

## Adding a New Field Type

Use the skill `.claude/skills/new-field-type/SKILL.md`.
