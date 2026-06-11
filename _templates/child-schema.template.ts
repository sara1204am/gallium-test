// Template: Zod schemas for a 1-N CHILD entity of a composite module.
// Save to: apps/web/src/server/http/schemas/{{parent}}-{{child}}.ts
// Modeled on apps/web/src/server/http/schemas/beneficiary-note.ts.
//
// Placeholders:
//   {{Child}}  PascalCase  e.g. FamilyMember
//   {{child}}  camelCase   e.g. familyMember
//   {{CHILD_CREATE_FIELDS}}  generated zod field block for create
//   {{CHILD_UPDATE_FIELDS}}  generated zod field block for update (.optional())
import { z } from 'zod';

export const {{child}}CreateSchema = z
  .object({
    {{CHILD_CREATE_FIELDS}}
  })
  .strict();
export type {{Child}}CreateInput = z.infer<typeof {{child}}CreateSchema>;

export const {{child}}UpdateSchema = z
  .object({
    {{CHILD_UPDATE_FIELDS}}
  })
  .strict()
  .refine((o) => Object.keys(o).length > 0, { message: 'empty_update' });
export type {{Child}}UpdateInput = z.infer<typeof {{child}}UpdateSchema>;
