import { z } from 'zod';
import { ANONYMIZER_ENTITY_TYPES } from '@ga10/shared/types/anonymizer';

// Entity ids are VarChar(50) (uuid by default, but seeds may use other shapes),
// so we validate length/shape loosely rather than strict uuid.
const entityId = z.string().min(1).max(50);
const entityType = z.enum(ANONYMIZER_ENTITY_TYPES);
const fieldName = z.string().min(1).max(100);

export const anonymizerLogsQuerySchema = z
  .object({
    status: z.enum(['all', 'FAILED']).default('all'),
    cursor: z.string().min(1).max(50).optional(),
    limit: z.coerce.number().int().min(1).max(100).default(50),
    entityId: entityId.optional(),
  })
  .strict();

export const anonymizerSearchQuerySchema = z
  .object({
    entityType,
    q: z.string().min(2).max(100),
  })
  .strict();

export const anonymizerFieldsQuerySchema = z
  .object({
    entityType,
    entityId,
  })
  .strict();

export const anonymizerBulkCandidatesQuerySchema = z
  .object({
    entityType,
  })
  .strict();

// Detection only ever receives field NAMES — never values (privacy by default).
export const anonymizerDetectSchema = z
  .object({
    entityType,
    fieldNames: z.array(fieldName).min(1).max(64),
  })
  .strict();

const fieldRule = z
  .object({
    field: fieldName,
    kind: z.enum(['none', 'system', 'custom']),
    presetId: z.string().min(1).max(120).optional(),
  })
  .strict();

export const anonymizerJobSchema = z
  .object({
    entityType,
    entityId,
    fieldRules: z.array(fieldRule).min(1).max(64),
  })
  .strict();

export const anonymizerBulkSchema = z
  .object({
    entityType,
    entityIds: z.array(entityId).min(1).max(50),
    fieldRules: z.array(fieldRule).min(1).max(64),
  })
  .strict();

export type AnonymizerLogsQuery = z.infer<typeof anonymizerLogsQuerySchema>;
export type AnonymizerSearchQuery = z.infer<typeof anonymizerSearchQuerySchema>;
export type AnonymizerBulkCandidatesQuery = z.infer<typeof anonymizerBulkCandidatesQuerySchema>;
export type AnonymizerFieldsQuery = z.infer<typeof anonymizerFieldsQuerySchema>;
export type AnonymizerDetectInput = z.infer<typeof anonymizerDetectSchema>;
export type AnonymizerJobInput = z.infer<typeof anonymizerJobSchema>;
export type AnonymizerBulkInput = z.infer<typeof anonymizerBulkSchema>;
