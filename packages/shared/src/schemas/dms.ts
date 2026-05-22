import { z } from 'zod';
import { fileMimeSchema, fileNameSchema, fileSizeSchema } from './upload';

// Tag and entity rules are shared between the upload modal (client) and the
// POST /api/dms route handler (server) so the validation contract stays in
// lockstep without each side reaching for its own shape.

export const dmsTagSchema = z
  .string()
  .min(1, 'Tag cannot be empty')
  .max(30, 'Tag must be 30 characters or less')
  .regex(/^[\w\s-]+$/, 'Tags allow letters, numbers, spaces and dashes');

export const dmsTagsSchema = z.array(dmsTagSchema).max(20, 'Up to 20 tags').default([]);

export const DMS_ENTITY_KINDS = ['none', 'beneficiary', 'office'] as const;
export type DmsEntityKind = (typeof DMS_ENTITY_KINDS)[number];

export const dmsEntitySchema = z
  .object({
    kind: z.enum(DMS_ENTITY_KINDS),
    id: z.string().max(50).optional(),
  })
  .refine((v) => v.kind === 'none' || (v.id && v.id.length > 0), {
    message: 'Select an item to attach to',
    path: ['id'],
  });

export const dmsUploadMetadataSchema = z.object({
  name: z.string().min(1).max(100),
  description: z.string().max(2000).optional().default(''),
  categoryCt: z.string().max(100).optional(),
  tags: dmsTagsSchema,
  entity: dmsEntitySchema,
});

export type DmsUploadMetadata = z.infer<typeof dmsUploadMetadataSchema>;

// What `POST /api/dms` accepts on the wire. Adds the file primitives to the
// metadata shape.
export const dmsInitUploadSchema = dmsUploadMetadataSchema.extend({
  fileName: fileNameSchema,
  fileMime: fileMimeSchema,
  fileSize: z.coerce.number().pipe(fileSizeSchema),
  // Legacy clients (and the existing inline Ga10Upload entry point) pass
  // model / modelId directly; the new modal uses `entity` instead. Accept
  // either; the service collapses them into model/modelId.
  model: z.string().max(100).optional(),
  modelId: z.string().max(50).optional(),
}).strict();

export type DmsInitUploadInput = z.infer<typeof dmsInitUploadSchema>;
