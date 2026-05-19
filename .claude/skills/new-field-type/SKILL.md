---
description: Add a new field type to the Ga10Forms engine. Use when the user wants a new input type (e.g. signature, color picker).
---

# New Form Field Type

## Inputs

- Field type key (e.g. `signature`, `color`).
- Component spec (props, UX behaviour).
- Default validator (Zod fragment).

## Steps

1. Create `apps/web/src/components/forms/fields/<Type>Field.tsx` from `_templates/form-field.template.tsx`.
2. Implement using PrimeReact base + RHF `<Controller>`.
3. Register in `apps/web/src/components/forms/registry.ts`:
   ```typescript
   registry.set('signature', SignatureField);
   ```
4. Add Zod fragment in `apps/web/src/components/forms/validators/<type>.ts` and import from `buildZodSchema`.
5. Update `packages/shared/src/types/forms.ts` if new field-level config props are needed.
6. Add a story/example in `apps/web/src/app/(dashboard)/admin/forms-playground/page.tsx` (optional).
7. Add component test `<Type>Field.test.tsx`.
8. Update `forms_field_type` catalog seed in `apps/web/prisma/seed.ts`.

## Rules

- `forms-engine.md`
- `react-patterns.md`
- `i18n.md`
- `testing.md`

## Reference field template

Always read `apps/web/src/components/forms/AGENTS.md` first, and copy from the simplest existing field (`Ga10FormsText.tsx`) before customising. Skeleton:

```tsx
'use client';
import { Controller } from 'react-hook-form';
import { InputText } from 'primereact/inputtext';
import type { FieldComponentProps } from '../ga10-forms.types';

export function Ga10FormsText({ field, control, errors, disabled }: FieldComponentProps) {
  return (
    <Controller
      name={field.key!}
      control={control}
      render={({ field: { onChange, value, name } }) => (
        <InputText
          id={`form-${field.key}`}
          name={name}
          value={value ?? ''}
          onChange={onChange}
          disabled={disabled || field.disabled}
          invalid={!!errors[field.key!]}
        />
      )}
    />
  );
}
```

## Validation

- Field renders, validates, persists value, and round-trips via RHF.
- Works in RTL.
- AI auto-suggest hook integrated if applicable (text-like fields).
