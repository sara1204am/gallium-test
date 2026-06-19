import { z } from 'zod';
import { objectFieldSchema, passwordSchema } from '@ga10/shared';
import { createListQuerySchema } from './list-query';

const optionalDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Expected YYYY-MM-DD').optional();

// Free-form tag labels (T1/T2). Trimmed, slug-safe, deduped at the service.
const tagsField = z
  .array(z.string().trim().min(1).max(50).regex(/^[\p{L}\p{N} _-]+$/u, 'tag_invalid_chars'))
  .max(50)
  .optional();

const baseFields = {
  genderCt: z.string().max(50).optional(),
  gradeLevel: z.string().max(50).optional(),
  cityCt: z.string().max(100).optional(),
  teacherCt: z.string().max(255).optional(),
  // Catalog-backed profile fields (codes; rendered as labels in the UI).
  maritalStatusCt: z.string().max(50).optional(),
  educationLevelCt: z.string().max(50).optional(),
  addressCountryCt: z.string().max(50).optional(),
  birthDate: optionalDate,
  photo: z.string().url().max(2048).optional(),
  objectField: objectFieldSchema,
  officeId: z.string().min(1).max(50).optional(),
  tags: tagsField,
  // FK to the dms row holding the profile photo; null clears it.
  profilePhotoDmsId: z.string().max(50).nullable().optional(),
  // Case management fields (Casper slice 1).
  caseType: z.string().max(50).optional(),
  assignedWorkerId: z.string().max(50).optional().nullable(),
  referralDate: optionalDate,
  riskLevelCt: z.string().max(50).optional(),
};

export const beneficiaryCreateSchema = z
  .object({
    firstName: z.string().min(1).max(255),
    lastName: z.string().min(1).max(255),
    email: z.string().email().max(254),
    username: z.string().min(3).max(255).regex(/^[a-zA-Z0-9_.-]+$/, 'Alphanumeric, dots, hyphens, underscores only'),
    password: passwordSchema,
    ...baseFields,
  })
  .strict();

export const beneficiaryUpdateSchema = z
  .object({
    firstName: z.string().min(1).max(255).optional(),
    lastName: z.string().min(1).max(255).optional(),
    email: z.string().email().max(254).optional(),
    username: z.string().min(3).max(255).regex(/^[a-zA-Z0-9_.-]+$/).optional(),
    password: passwordSchema.optional(),
    status: z.enum(['active', 'inactive']).optional(),
    ...baseFields,
  })
  .strict();

export const beneficiaryListQuerySchema = createListQuerySchema({
  filters: {
    status: z.enum(['active', 'inactive']).optional(),
    officeId: z.string().min(1).max(50).optional(),
    genderCt: z.string().max(50).optional(),
  },
});

// Full-dataset export: the list query + output format, requested columns
// (comma-separated visible keys, in order), and locale for catalog labels.
export const beneficiaryExportQuerySchema = beneficiaryListQuerySchema.extend({
  format: z.enum(['csv', 'xlsx']).default('csv'),
  columns: z.string().max(2000).optional(),
  locale: z.string().max(10).optional(),
});

export type BeneficiaryCreateInput = z.infer<typeof beneficiaryCreateSchema>;
export type BeneficiaryUpdateInput = z.infer<typeof beneficiaryUpdateSchema>;
export type BeneficiaryListQuery = z.infer<typeof beneficiaryListQuerySchema>;
export type BeneficiaryExportQuery = z.infer<typeof beneficiaryExportQuerySchema>;

export const bulkBeneficiarySchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('delete'), ids: z.array(z.string().uuid()).min(1).max(200) }),
  z.object({ type: z.literal('assign_office'), ids: z.array(z.string().uuid()).min(1).max(200), officeId: z.string().uuid() }),
  z.object({ type: z.literal('update_status'), ids: z.array(z.string().uuid()).min(1).max(200), status: z.string().max(50) }),
]);
export type BulkBeneficiaryInput = z.infer<typeof bulkBeneficiarySchema>;
