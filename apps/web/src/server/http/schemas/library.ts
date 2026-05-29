import { z } from 'zod';
import { LIBRARY_TYPES, LIBRARY_STATUSES } from '../../repositories/library.repository';
import { fileMimeSchema, fileNameSchema, fileSizeSchema } from '@ga10/shared';

export const libraryQuerySchema = z.object({
  cursor: z.string().max(50).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  search: z.string().max(255).optional(),
  /** NL semantic search via pgvector. When present, takes precedence over `search`. */
  q: z.string().max(500).optional(),
  type: z.enum(LIBRARY_TYPES).optional(),
  status: z.enum(LIBRARY_STATUSES).optional(),
  /** Comma-separated list of types for multiselect filtering (e.g. "document,link"). */
  types: z.string().max(200).optional().transform((v) => v?.split(',').filter(Boolean)),
  /** Comma-separated list of statuses for multiselect filtering (e.g. "draft,published"). */
  statuses: z.string().max(100).optional().transform((v) => v?.split(',').filter(Boolean)),
  /** Comma-separated scan status filter (e.g. "CLEAN" or "CLEAN,PENDING"). */
  scanStatus: z.string().max(200).optional().transform((v) => v?.split(',').filter(Boolean)),
  categoryCt: z.string().max(100).optional(),
  officeId: z.string().max(50).optional(),
});

export const libraryCreateLinkSchema = z.object({
  name: z.string().min(1).max(255),
  description: z.string().max(2000).optional(),
  type: z.enum(['link', 'embed']),
  url: z.string().url().max(2000).optional(),
  embedCode: z.string().max(5000).optional(),
  categoryCt: z.string().max(100).optional(),
  tags: z.array(z.string().max(50)).max(20).optional(),
  officeId: z.string().max(50).optional(),
  expiresAt: z.coerce.date().optional(),
  sortOrder: z.coerce.number().int().min(0).default(0),
});

export const libraryUploadInitSchema = z.object({
  name: z.string().min(1).max(255),
  description: z.string().max(2000).optional(),
  type: z.enum(['document', 'image', 'audio', 'video']),
  fileName: fileNameSchema,
  fileMime: fileMimeSchema,
  fileSize: z.coerce.number().pipe(fileSizeSchema),
  categoryCt: z.string().max(100).optional(),
  tags: z.array(z.string().max(50)).max(20).optional(),
  officeId: z.string().max(50).optional(),
  expiresAt: z.coerce.date().optional(),
  sortOrder: z.coerce.number().int().min(0).default(0),
});

export const libraryUpdateSchema = z
  .object({
    name: z.string().min(1).max(255),
    description: z.string().max(2000),
    url: z.string().url().max(2000),
    embedCode: z.string().max(5000),
    categoryCt: z.string().max(100),
    tags: z.array(z.string().max(50)).max(20),
    officeId: z.string().max(50),
    expiresAt: z.coerce.date().nullable(),
    sortOrder: z.coerce.number().int().min(0),
  })
  .partial()
  .refine((v) => Object.keys(v).length > 0, { message: 'at least one field required' });

export const libraryAttachSchema = z.object({
  libraryId: z.string().max(50),
  entityType: z.string().max(50),
  entityId: z.string().max(50),
  note: z.string().max(1000).optional(),
});

export const libraryProgressSchema = z.object({
  progressPct: z.coerce.number().int().min(0).max(100),
  lastPosition: z.record(z.unknown()).optional(),
});

export const libraryLogSchema = z.object({
  actionType: z.enum(['view', 'download', 'preview', 'quick_link']),
});

export const libraryAskSchema = z
  .object({
    messages: z.array(
      z.object({
        role: z.enum(['user', 'assistant']),
        content: z.string().min(1).max(2000),
      })
    ).min(1).max(50),
    topK: z.coerce.number().int().min(1).max(10).default(5),
  })
  .strict();

// ─── Favorites / AI suggest / link metadata ──────────────────────────────────

/** Body for `POST /api/library/link-metadata` — fetch OG/title/favicon. */
export const libraryLinkMetadataSchema = z
  .object({
    url: z.string().url().max(2000),
  })
  .strict();

/**
 * Body for `POST /api/library/suggest` — AI metadata suggestions. Either a file
 * descriptor (`filename` + optional `mime`) or a `url` must be supplied.
 */
export const librarySuggestSchema = z
  .object({
    filename: z.string().min(1).max(255).optional(),
    mime: z.string().max(150).optional(),
    url: z.string().url().max(2000).optional(),
  })
  .strict()
  .refine((v) => Boolean(v.filename) || Boolean(v.url), {
    message: 'either filename or url is required',
  });

// ─── Direct file upload — multipart / resumable + replace ─────────────────────
// LU-0 Wave-0 contract.

/** Body for `POST /api/library/upload/multipart` — start a multipart upload. */
export const multipartInitSchema = z
  .object({
    name: z.string().min(1).max(255),
    description: z.string().max(2000).optional(),
    type: z.enum(['document', 'image', 'audio', 'video']),
    fileName: fileNameSchema,
    fileMime: fileMimeSchema,
    fileSize: z.coerce.number().pipe(fileSizeSchema),
    categoryCt: z.string().max(100).optional(),
    tags: z.array(z.string().max(50)).max(20).optional(),
    officeId: z.string().max(50).optional(),
    expiresAt: z.coerce.date().optional(),
    sortOrder: z.coerce.number().int().min(0).default(0),
  })
  .strict();

/** Body for `POST /api/library/upload/multipart/[id]/part` — presign one part. */
export const multipartPartSchema = z
  .object({
    partNumber: z.coerce.number().int().min(1).max(10000),
  })
  .strict();

/** Body for `POST /api/library/upload/multipart/[id]/complete` — ETag list. */
export const multipartCompleteSchema = z
  .object({
    parts: z
      .array(
        z
          .object({
            partNumber: z.coerce.number().int().min(1).max(10000),
            etag: z.string().min(1).max(255),
          })
          .strict(),
      )
      .min(1)
      .max(10000),
  })
  .strict();

/** Body for `POST /api/library/[id]/replace` — init a replace upload. */
export const libraryReplaceInitSchema = z
  .object({
    fileName: fileNameSchema,
    fileMime: fileMimeSchema,
    fileSize: z.coerce.number().pipe(fileSizeSchema),
  })
  .strict();

export type LibraryQuery = z.infer<typeof libraryQuerySchema>;
export type LibraryCreateLinkInput = z.infer<typeof libraryCreateLinkSchema>;
export type LibraryUploadInitInput = z.infer<typeof libraryUploadInitSchema>;
export type LibraryUpdateInput = z.infer<typeof libraryUpdateSchema>;
export type LibraryAskInput = z.infer<typeof libraryAskSchema>;
export type MultipartInitBody = z.infer<typeof multipartInitSchema>;
export type MultipartPartBody = z.infer<typeof multipartPartSchema>;
export type MultipartCompleteBody = z.infer<typeof multipartCompleteSchema>;
export type LibraryReplaceInitBody = z.infer<typeof libraryReplaceInitSchema>;
export type LibraryLinkMetadataInput = z.infer<typeof libraryLinkMetadataSchema>;
export type LibrarySuggestInput = z.infer<typeof librarySuggestSchema>;
