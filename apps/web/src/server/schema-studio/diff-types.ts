// Schema Studio — diff AST.
// The AI produces a SchemaDiff that the apply layer turns into BOTH:
//   1) a Prisma migration SQL file (CREATE TABLE / ALTER TABLE statements)
//   2) edits appended to schema.prisma (new model { … } blocks, new fields)
// The same shape is consumed by the undo path to reverse the changes.

import { z } from 'zod';

// ─── Field shape ─────────────────────────────────────────────────────────────

export const prismaFieldSchema = z.object({
  name: z.string().min(1).max(100).regex(/^[a-zA-Z_][a-zA-Z0-9_]*$/),
  // Limit to the types Schema Studio understands. Anything fancier
  // (enums, unions, JSON shape coercion) is intentionally out of scope.
  type: z.enum(['String', 'Int', 'Float', 'Boolean', 'DateTime', 'Json']),
  optional: z.boolean().default(false),
  unique: z.boolean().default(false),
  default: z.string().max(100).optional(),
  /** Plain SQL column name override (when the Prisma field is camelCase). */
  mapTo: z.string().max(100).optional(),
});
export type PrismaField = z.infer<typeof prismaFieldSchema>;

export const prismaIndexSchema = z.object({
  fields: z.array(z.string().min(1).max(100)).min(1).max(6),
  unique: z.boolean().default(false),
  name: z.string().max(200).optional(),
});
export type PrismaIndex = z.infer<typeof prismaIndexSchema>;

// ─── Operations ──────────────────────────────────────────────────────────────

const idField: PrismaField = {
  name: 'id', type: 'String', optional: false, unique: false, default: 'uuid()',
};

export const addModelOpSchema = z.object({
  kind: z.literal('addModel'),
  name: z.string().min(1).max(100).regex(/^[a-z][a-z0-9_]*$/),
  fields: z.array(prismaFieldSchema).min(1).max(40),
  indexes: z.array(prismaIndexSchema).max(10).optional(),
});

export const addFieldOpSchema = z.object({
  kind: z.literal('addField'),
  model: z.string().min(1).max(100),
  field: prismaFieldSchema,
});

export const addIndexOpSchema = z.object({
  kind: z.literal('addIndex'),
  model: z.string().min(1).max(100),
  index: prismaIndexSchema,
});

export const dropModelOpSchema = z.object({
  kind: z.literal('dropModel'),
  name: z.string().min(1).max(100),
});

export const dropFieldOpSchema = z.object({
  kind: z.literal('dropField'),
  model: z.string().min(1).max(100),
  name: z.string().min(1).max(100),
});

export const dropIndexOpSchema = z.object({
  kind: z.literal('dropIndex'),
  model: z.string().min(1).max(100),
  name: z.string().min(1).max(200),
});

export const schemaOpSchema = z.union([
  addModelOpSchema, addFieldOpSchema, addIndexOpSchema,
  dropModelOpSchema, dropFieldOpSchema, dropIndexOpSchema,
]);
export type SchemaOp = z.infer<typeof schemaOpSchema>;

export const schemaDiffSchema = z.object({
  ops: z.array(schemaOpSchema).min(1).max(20),
  rationale: z.string().max(2000).optional(),
});
export type SchemaDiff = z.infer<typeof schemaDiffSchema>;

// Default values commonly used by AI-generated models — surfaced here so the
// apply path can recognize them.
export const DESTRUCTIVE_OP_KINDS: ReadonlyArray<SchemaOp['kind']> = [
  'dropModel', 'dropField', 'dropIndex',
];

export function isDestructive(diff: SchemaDiff): boolean {
  return diff.ops.some((op) => (DESTRUCTIVE_OP_KINDS as readonly string[]).includes(op.kind));
}

/** Convenience for AI prompts — the default id field every new model gets. */
export const DEFAULT_ID_FIELD = idField;
