# Ga10Forms — Runtime Form Renderer

Renders a `FormField[]` schema (defined in `@ga10/shared/types/forms`) as a working
form. This is the single shared renderer consumed by both the Editor's live-preview
drawer and the `/forms` runtime (and any other page that fills a form).

## Structure

```
forms/
├── Ga10Form.tsx            — the SINGLE public door: thin wrapper over the renderer;
│                             `formId` XOR `schema`, forwardRef (Ga10FormHandle)
├── Ga10FormsRenderer.tsx   — internal engine: useForm + zodResolver(buildResponseSchema)
├── FormNodeRenderer.tsx    — recursive node renderer (container / wizard / array nodes)
├── FieldRow.tsx            — per-field wrapper: label, help, error, AI suggest slot
├── SuggestButton.tsx       — AI auto-suggest popover (text/textarea only)
├── registry.ts             — FieldType → FieldDefinition map ({ component, viewComponent })
├── types.ts                — FieldComponentProps, ViewComponentProps, FieldDefinition, RenderMode, FieldBlocks
├── piping.ts               — `{{field.x}}` interpolation in labels/help
├── useFormBlocks.ts        — runtime calc / show-when / require-when blocks (DSL)
├── preview-adapter.ts      — FieldElement[] → FormField[] for the editor live preview
├── forms.css               — renderer styles (restyled to the Form Engine redesign)
├── index.ts                — public exports (Ga10Form, Ga10FormsRenderer, fieldRegistry, adapters, types)
├── pdf/
│   ├── FormResponsePdf.tsx — print/PDF layout for a submitted response
│   └── PrintFormButton.tsx — trigger button (uses `print` render mode)
└── fields/                 — one Ga10Forms<Type>.tsx per registered field, plus
    │                         view-helpers.tsx (ViewText, ViewOption, …). Current set:
    ├── Text / Textarea / MaskedText / Password / Number / Slider / Email / Phone
    ├── Date / Datetime / Time / Select / Autocomplete / Multiselect / Radio / Checkbox / Switch
    ├── File / Upload / MultipleUpload / Image / Signature / Rating / Consent / Map / Matrix / Group
    └── RichText / Message / Calculate / Hidden
```

## Contract (strict)

- Client and server share the SAME Zod schema: `buildResponseSchema(fields)` from
  `@ga10/shared`. The renderer wires `zodResolver(buildResponseSchema(inputFields))`;
  the server re-validates submissions with the same builder. Never trust client
  validation alone.
- All fields use RHF `<Controller>` so `aria-invalid` reflects validation state
  without forcing parent re-renders. Field components do NOT validate locally.
- `field.label` is ALREADY translated by the caller. Do NOT call `useTranslations`
  inside field components. Only renderer chrome (submit button, draft banner,
  validation summary) uses `useTranslations('forms.renderer')`.
- Catalogs come from props (`catalogs` / resolved at the renderer level), never
  fetched inside a field.

## Render modes (REQ-14)

`mode='form'` (default) is interactive. `view | card | table | print | summary`
render each field's `viewComponent`. `print` honors `field.pdf.hidden`.

## AI Suggest

`enableAiSuggest` (default true) shows a "✨ Suggest" button on text/textarea fields.
Clicking calls `useAIAutoSuggest` (Dexie first, then `/api/ai/suggest`). Selecting a
value writes back via `setValue(name, v, { shouldValidate: true })`.

## Adding a New Field Type

See `.claude/skills/new-field-type/SKILL.md`. Summary:
1. Create `fields/Ga10Forms<Type>.tsx` exporting `{ component, viewComponent }`.
2. Register it in `registry.ts`.
3. Add a case in `packages/shared/src/types/forms-zod.ts` `fieldSchema()`.
4. Add a story / render test.

## Theming & RTL

- All styling uses CSS variables (`--color-*`, `--radius`) and lives in `forms.css`
  scoped under `.ga10-form` / `.form-view`.
- Logical properties (`inset-inline`, `margin-inline`, `text-align: start`) keep RTL
  correct without `dir`-specific overrides.

## Rules

- `react-patterns.md` — Forms use RHF + Zod, never raw `useState` for fields.
- `forms-engine.md` — single source of truth for `FormField` schema is `@ga10/shared`.
- `i18n.md` — `field.label` is already translated by the caller.
- `security.md` — server validates submissions via the same `buildResponseSchema`.
