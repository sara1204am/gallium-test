// Sync v2 — shared Zod schemas + inferred types.
//
// These are the contract between the client sync engine (SharedWorker) and the
// server `/api/sync/*` routes. Both sides import the same schemas so the wire
// format cannot drift. See 04-DATA-MODELS §5.
//
// "v2" is the protocol version (clients send `X-Sync-Version: 2`), not a rename
// of the engine. All object schemas use `.strict()` to reject unknown keys.
import { z } from 'zod';

// ─── Entity types ─────────────────────────────────────────────────────────────

export const SyncEntityTypeV2Schema = z.enum([
  'beneficiary',
  'formResponse',
  'beneficiaryFormAssignment',
  'dms',
  'subjectConsentAcceptance',
  'library',
  'catalog',
  'catalogItem',
  'formDefinition',
  'addressBook',
  'translationKey',
  'translationValue',
  'formEngineTranslation',
]);
export type SyncEntityTypeV2 = z.infer<typeof SyncEntityTypeV2Schema>;

export const SyncKindSchema = z.enum(['create', 'update', 'delete']);
export type SyncKind = z.infer<typeof SyncKindSchema>;

// ─── Op ───────────────────────────────────────────────────────────────────────

export const ClientMetaSchema = z
  .object({
    surface: z.string().max(50).optional(),
    route: z.string().max(200).optional(),
  })
  .strict();
export type ClientMeta = z.infer<typeof ClientMetaSchema>;

export const SyncOpV2Schema = z
  .object({
    opId: z.string().min(8).max(50),
    entityType: SyncEntityTypeV2Schema,
    entityId: z.string().min(1).max(50),
    kind: SyncKindSchema,
    fields: z
      .record(z.unknown())
      .refine((o) => Object.keys(o).length <= 200, { message: 'max 200 fields per op' }),
    baseVersion: z.number().int().nonnegative().nullable(),
    authoredAt: z.number().int().positive(),
    deviceId: z.string().min(1).max(80),
    clientMeta: ClientMetaSchema.optional(),
  })
  .strict();
export type SyncOpV2 = z.infer<typeof SyncOpV2Schema>;

// ─── Device meta ────────────────────────────────────────────────────────────────

export const DeviceMetaSchema = z
  .object({
    deviceId: z.string().min(1).max(80),
    userAgent: z.string().min(1).max(500),
    appVersion: z.string().max(20).optional(),
    tabId: z.string().uuid().optional(),
  })
  .strict();
export type DeviceMeta = z.infer<typeof DeviceMetaSchema>;

// ─── Push request ─────────────────────────────────────────────────────────────

export const PushV2RequestSchema = z
  .object({
    ops: z.array(SyncOpV2Schema).min(1).max(50),
    deviceMeta: DeviceMetaSchema,
    capabilities: z.array(z.enum(['file-queue', 'push', 'v2-merge', 'three-way'])).optional(),
    dryRun: z.boolean().default(false),
    telemetry: z.object({ sessionId: z.string().uuid() }).optional(),
  })
  .strict();
export type PushV2Request = z.infer<typeof PushV2RequestSchema>;

// ─── Op outcomes (discriminated union) ──────────────────────────────────────────

export const OpOutcomeAppliedSchema = z.object({
  opId: z.string(),
  result: z.literal('applied'),
  version: z.number().int().min(1),
  entityId: z.string(),
  snapshot: z.record(z.unknown()).optional(),
});

export const OpOutcomeDroppedReasonSchema = z.enum([
  'already_applied',
  'no_op_after_merge',
  'office_scope',
  'entity_not_found',
  'not_found',
  'context_lost',
  'parent_not_found',
]);
export type OpOutcomeDroppedReason = z.infer<typeof OpOutcomeDroppedReasonSchema>;

export const OpOutcomeDroppedSchema = z.object({
  opId: z.string(),
  result: z.literal('dropped'),
  reason: OpOutcomeDroppedReasonSchema,
  entityId: z.string(),
});

export const ConflictRowV2Schema = z.object({
  field: z.string().max(100),
  baseValue: z.unknown(),
  currentValue: z.unknown(),
  proposedValue: z.unknown(),
});
export type ConflictRowV2 = z.infer<typeof ConflictRowV2Schema>;

export const OpOutcomeConflictSchema = z.object({
  opId: z.string(),
  result: z.literal('conflict'),
  entityId: z.string(),
  baseVersion: z.number().int().nullable(),
  currentVersion: z.number().int(),
  conflicts: z.array(ConflictRowV2Schema),
});

export const OpOutcomeErrorSchema = z.object({
  opId: z.string(),
  result: z.literal('error'),
  message: z.string().max(500),
  code: z
    .enum(['internal', 'db_unavailable', 'version_too_old', 'office_scope', 'not_found'])
    .optional(),
  retryable: z.boolean(),
  entityId: z.string(),
});

export const OpOutcomeV2Schema = z.discriminatedUnion('result', [
  OpOutcomeAppliedSchema,
  OpOutcomeDroppedSchema,
  OpOutcomeConflictSchema,
  OpOutcomeErrorSchema,
]);
export type OpOutcomeV2 = z.infer<typeof OpOutcomeV2Schema>;

export const PushV2ResponseSchema = z.object({
  outcomes: z.array(OpOutcomeV2Schema),
  serverTime: z.number().int(),
  syncVersion: z.literal(2),
});
export type PushV2Response = z.infer<typeof PushV2ResponseSchema>;

// ─── Pull ───────────────────────────────────────────────────────────────────────

export const PulledRowSchema = z.object({
  id: z.string(),
  version: z.number().int(),
  lastSyncedAt: z.string().datetime(),
  data: z.record(z.unknown()),
  freshness: z.enum(['fresh', 'stale', 'conflicting']).optional(),
});
export type PulledRow = z.infer<typeof PulledRowSchema>;

export const PullPageV2Schema = z.object({
  entityType: SyncEntityTypeV2Schema,
  items: z.array(PulledRowSchema),
  cursor: z.string().datetime().nullable(),
  hasMore: z.boolean(),
  tombstones: z
    .array(
      z.object({
        entityId: z.string(),
        deletedAt: z.string().datetime(),
      }),
    )
    .optional(),
});
export type PullPageV2 = z.infer<typeof PullPageV2Schema>;

export const PullV2ResponseSchema = z.object({
  pages: z.array(PullPageV2Schema),
  serverTime: z.number().int(),
  syncVersion: z.literal(2),
  syncRequired: z.boolean().optional(),
});
export type PullV2Response = z.infer<typeof PullV2ResponseSchema>;

// ─── Upload op (file queue) ─────────────────────────────────────────────────────
// UploadOpV2 — the upload queue's wire/record shape. The OPFS-backed file upload
// worker (F5) reads these; declared here so client + worker share one type.

export const UploadOpStatusSchema = z.enum(['pending', 'in_flight', 'done', 'error', 'dead']);
export type UploadOpStatus = z.infer<typeof UploadOpStatusSchema>;

export const UploadOpV2Schema = z
  .object({
    id: z.string().min(1).max(50),
    entityType: SyncEntityTypeV2Schema,
    entityId: z.string().min(1).max(50),
    opfsPath: z.string().min(1).max(500),
    fileName: z.string().min(1).max(255),
    fileMime: z.string().min(1).max(150),
    fileSize: z.number().int().nonnegative(),
    status: UploadOpStatusSchema,
    attempts: z.number().int().nonnegative(),
    nextAttemptAt: z.number().int().nonnegative(),
    createdAt: z.number().int().nonnegative(),
  })
  .strict();
export type UploadOpV2 = z.infer<typeof UploadOpV2Schema>;

// ─── Upload presign (F5: POST /api/upload/presign) ───────────────────────────
// The client (online flow + offline upload worker) asks the server for a
// presigned target before PUTting the bytes directly to MinIO/S3. Files over the
// multipart threshold get an `uploadId` + `chunkSize` and the client uploads in
// parts; otherwise a single presigned PUT URL is returned.

/** Threshold (bytes) above which the server initiates a multipart upload. */
export const PRESIGN_MULTIPART_THRESHOLD = 50 * 1024 * 1024; // 50 MB
/** Part size (bytes) the client should slice multipart uploads into. */
export const PRESIGN_CHUNK_SIZE = 10 * 1024 * 1024; // 10 MB

export const PresignRequestSchema = z
  .object({
    entityType: SyncEntityTypeV2Schema,
    entityId: z.string().min(1).max(50),
    fileName: z.string().min(1).max(255),
    fileMime: z.string().min(1).max(150),
    fileSize: z.number().int().nonnegative().max(100 * 1024 * 1024),
  })
  .strict();
export type PresignRequest = z.infer<typeof PresignRequestSchema>;

export const PresignResponseSchema = z
  .object({
    /** Object storage key the bytes are written under. */
    key: z.string().min(1),
    /** Presigned URL. For multipart this is the part-URL template (ends with `partNumber=`). */
    url: z.string().min(1),
    method: z.enum(['PUT', 'POST']),
    /** Headers the client must echo on the upload request (e.g. content-type). */
    headers: z.record(z.string(), z.string()),
    /** ISO timestamp after which the presigned URL is rejected. */
    expiresAt: z.string(),
    multipart: z.boolean(),
    /** Present only when `multipart === true`. */
    chunkSize: z.number().int().positive().optional(),
    uploadId: z.string().optional(),
  })
  .strict();
export type PresignResponse = z.infer<typeof PresignResponseSchema>;
