// Shared Zod schemas for the runtime form payload and the wire format used by
// the offline-caching layer.
//
// Two concerns live here:
//   1. `formSchemaSchema`               — runtime renderer shape ({ code,
//                                         title?, fields[] }) mirroring
//                                         `FormSchema` in `../types/forms.ts`.
//   2. `serializedFormDefinitionSchema` — wire format returned by
//                                         `GET /api/forms/definitions` and
//                                         persisted by the offline DB.
//
// Field-level shapes here intentionally stay loose (the runtime renderer is
// driven by `FormField` which is itself open-ended — `validators` and `ui` are
// free-form records). The richer Form Engine package schema lives in
// `./form-engine.ts` and is a different artifact (multi-form publish bundle);
// it is not duplicated here.

import { z } from 'zod';
import type { FormField, FormSchema, SerializedFormDefinition } from '../types/forms';

// ─── Field-level (renderer view) ─────────────────────────────────────────────

// Mirrors `FieldType` in ../types/forms.ts — keep in lockstep. (Previously this
// enum was missing `password`/`message`/`calculate`/`hidden`, which would make
// the resolver wrongly reject valid lowered forms carrying those types.)
export const fieldTypeSchema = z.enum([
  'text',
  'textarea',
  'number',
  'email',
  'password',
  'phone',
  'date',
  'datetime',
  'select',
  'multiselect',
  'radio',
  'checkbox',
  'switch',
  'file',
  'image',
  'signature',
  'address',
  'rich-text',
  'ai-suggest',
  'consent',
  'rating',
  'matrix',
  'group',
  // Tier-2 renderers pulled forward from the zn45 roadmap (D-09 → implemented).
  'map',
  'slider',
  'autocomplete',
  'masked-text',
  'select-input',
  'multiple-upload',
  'time',
  'message',
  'calculate',
  'hidden',
  'section',
]);

export const formFieldOptionSchema = z
  .object({
    value: z.string(),
    label: z.string(),
  })
  .strict();

export const catalogRefSchema = z
  .object({
    catalog: z.string(),
    dependsOn: z.array(z.string()).optional(),
    filter: z.record(z.string()).optional(),
  })
  .strict();

export const fieldValidatorEntrySchema = z
  .object({
    kind: z.string(),
    args: z.record(z.unknown()).optional(),
  })
  .strict();

export const formFieldSchema: z.ZodType<FormField> = z
  .object({
    name: z.string().min(1),
    type: fieldTypeSchema,
    label: z.string().optional(),
    help: z.string().optional(),
    placeholder: z.string().optional(),
    required: z.boolean().optional(),
    defaultValue: z.unknown().optional(),
    formCode: z.string().optional(),
    options: z.array(formFieldOptionSchema).optional(),
    catalog: catalogRefSchema.optional(),
    validators: z.array(fieldValidatorEntrySchema).optional(),
    ui: z.record(z.unknown()).optional(),
    visibleIf: z.string().optional(),
  })
  // Tolerant on purpose: forward-compat with future renderer-only keys.
  .passthrough();

// ─── Form-level (renderer view) ──────────────────────────────────────────────

export const formSchemaSchema: z.ZodType<FormSchema> = z
  .object({
    code: z.string().min(1),
    title: z.string().optional(),
    fields: z.array(formFieldSchema),
  })
  .strict();

// ─── Wire format for offline cache / periodic sync ───────────────────────────

export const serializedFormDefinitionSchema: z.ZodType<SerializedFormDefinition> = z
  .object({
    formId: z.string(),
    version: z.number().int().nonnegative(),
    schema: formSchemaSchema,
  })
  .strict();
