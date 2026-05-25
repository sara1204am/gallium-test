# Ga10Forms — Form Renderer

Renders a `FormField[]` schema (defined in `@ga10/shared/types/forms`) as a working form. The renderer is the single integration point used by `app/forms/[id]/` and any other page that fills a form.

## Structure

```
forms/
├── Ga10FormsRenderer.tsx   — top-level: useForm + zodResolver(buildResponseSchema)
├── FieldRow.tsx            — per-field wrapper: label, help, error, AI suggest slot
├── SuggestButton.tsx       — AI auto-suggest popover (text/textarea only)
├── registry.ts             — FieldType → FieldDefinition map ({ component, viewComponent })
├── types.ts                — FieldComponentProps, ViewComponentProps, FieldDefinition, RenderMode
├── index.ts                — public exports
└── fields/
    ├── view-helpers.tsx    — shared read-only primitives (ViewText, ViewOption, ViewBoolean, …)
    ├── Ga10FormsText.tsx
    ├── Ga10FormsTextarea.tsx
    ├── Ga10FormsNumber.tsx
    ├── Ga10FormsEmail.tsx
    ├── Ga10FormsPhone.tsx
    ├── Ga10FormsDate.tsx
    ├── Ga10FormsDatetime.tsx
    ├── Ga10FormsSelect.tsx
    ├── Ga10FormsMultiselect.tsx
    ├── Ga10FormsRadio.tsx
    ├── Ga10FormsCheckbox.tsx
    ├── Ga10FormsSwitch.tsx
    ├── Ga10FormsFile.tsx
    ├── Ga10FormsImage.tsx
    └── Ga10FormsSignature.tsx
```

## Validation

Client and server share the same Zod schema (`buildResponseSchema` in `@ga10/shared`). Per-field validation rules:

| Type        | Rule                                                          |
|-------------|---------------------------------------------------------------|
| text/textarea | `min(1)` if required, plus `minLength`/`maxLength`/`pattern` |
| number      | `coerce.number().finite()`, plus `min`/`max`/`integer`        |
| email       | RFC-compliant via `z.string().email()`                        |
| phone       | `/^\+?[\d\s\-(). ]{6,20}$/`                                   |
| date        | `YYYY-MM-DD`                                                  |
| datetime    | `YYYY-MM-DDTHH:MM`                                            |
| select/radio | `enum` of `options`                                          |
| multiselect | array of `enum`, `min(1)` if required                         |
| checkbox    | `z.literal(true)` if required (terms of service)              |
| switch      | `boolean`, default false                                      |
| signature   | `data:image/png;base64,…` data-URL                            |
| file/image  | File-like object OR non-empty string (upload key)             |

Custom rules ride along on `field.validators[]`:

```ts
{ kind: 'minLength', args: { value: 3 } }
{ kind: 'maxLength', args: { value: 200 } }
{ kind: 'pattern',   args: { value: '^[A-Z]', message: 'must start uppercase' } }
{ kind: 'min',       args: { value: 0 } }
{ kind: 'max',       args: { value: 120 } }
{ kind: 'integer' }
{ kind: 'minItems',  args: { value: 1 } }    // multiselect
{ kind: 'maxItems',  args: { value: 5 } }    // multiselect
{ kind: 'url' }                              // text only
```

## RHF Pattern

All fields use `Controller` so `aria-invalid` reflects validation state without forcing parent re-renders. The renderer wires `zodResolver(buildResponseSchema(fields))`; field components don't validate locally.

## AI Suggest

`enableAiSuggest` (default `true`) shows a "✨ Suggest" button on text/textarea fields. Clicking calls `useAIAutoSuggest` which checks Dexie first then `/api/ai/suggest`. Selecting a value writes back via `setValue(name, v, { shouldValidate: true })`.

## Adding a New Field Type

See `.claude/skills/new-field-type/SKILL.md`. Summary:
1. Create `fields/Ga10Forms<Type>.tsx` following the existing pattern.
2. Register it in `registry.ts`.
3. Add a case in `packages/shared/src/types/forms-zod.ts` `fieldSchema()`.
4. Add a story in `apps/web/src/stories/FormRenderer.stories.tsx`.

## Theming & RTL

- All styling uses CSS variables (`--color-*`, `--radius`) declared at the layout level.
- Logical properties (`insetInlineStart`, `marginInlineEnd`) keep RTL correct without `dir`-specific overrides.

## Rules

- `react-patterns.md` — Forms use RHF + Zod, never raw `useState` for fields.
- `forms-engine.md` — single source of truth for `FormField` schema is `@ga10/shared`.
- `i18n.md` — `field.label` is already translated by the caller; do not call `useTranslations` inside field components.
- `security.md` — server validates submissions via the same `buildResponseSchema`. Never trust client validation alone.
