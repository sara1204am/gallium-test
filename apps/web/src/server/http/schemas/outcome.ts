import { z } from 'zod';

const INDICATOR_CODE_REGEX = /^[a-z][a-z0-9_]{1,79}$/;

export const indicatorCreateSchema = z
  .object({
    code: z.string().regex(INDICATOR_CODE_REGEX),
    name: z.string().min(1).max(150),
    nameTranslations: z.record(z.string()).optional().nullable(),
    domain: z.string().max(80).optional().nullable(),
    scaleId: z.string().min(1).max(50),
    status: z.boolean().optional().default(true),
  })
  .strict();

export const indicatorUpdateSchema = z
  .object({
    name: z.string().min(1).max(150).optional(),
    nameTranslations: z.record(z.string()).optional().nullable(),
    domain: z.string().max(80).optional().nullable(),
    scaleId: z.string().min(1).max(50).optional(),
    status: z.boolean().optional(),
  })
  .strict();

export const bindingCreateSchema = z
  .object({
    formDefinitionId: z.string().min(1).max(50),
    fieldName: z.string().min(1).max(120),
    indicatorId: z.string().min(1).max(50),
    scaleId: z.string().min(1).max(50),
    valueMap: z.record(z.string()).optional().nullable(),
  })
  .strict();

export const bindingUpdateSchema = z
  .object({
    fieldName: z.string().min(1).max(120).optional(),
    indicatorId: z.string().min(1).max(50).optional(),
    scaleId: z.string().min(1).max(50).optional(),
    valueMap: z.record(z.string()).optional().nullable(),
  })
  .strict();

export const outcomeListQuerySchema = z.object({
  cursor: z.string().optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50),
  search: z.string().max(100).optional(),
});

export const bindingListQuerySchema = z.object({
  formDefinitionId: z.string().optional(),
  cursor: z.string().optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50),
});

export const measurementListQuerySchema = z.object({
  indicatorId: z.string().optional(),
});

export type IndicatorCreateInput = z.infer<typeof indicatorCreateSchema>;
export type IndicatorUpdateInput = z.infer<typeof indicatorUpdateSchema>;
export type BindingCreateInput = z.infer<typeof bindingCreateSchema>;
export type BindingUpdateInput = z.infer<typeof bindingUpdateSchema>;

// ── Scale option schemas ───────────────────────────────────────────────────────

const SCALE_OPTION_CODE_REGEX = /^[A-Za-z0-9_-]{1,40}$/;

export const scaleOptionCreateSchema = z
  .object({
    code: z.string().regex(SCALE_OPTION_CODE_REGEX),
    label: z.string().min(1).max(150),
    labelTranslations: z.record(z.string()).optional().nullable(),
    rank: z.coerce.number().optional().nullable(),
    isNA: z.boolean().optional().default(false),
    sortOrder: z.coerce.number().int().min(0),
  })
  .strict();

export const scaleOptionUpdateSchema = z
  .object({
    label: z.string().min(1).max(150).optional(),
    labelTranslations: z.record(z.string()).optional().nullable(),
    rank: z.coerce.number().optional().nullable(),
    isNA: z.boolean().optional(),
    sortOrder: z.coerce.number().int().min(0).optional(),
  })
  .strict();

export type ScaleOptionCreateInput = z.infer<typeof scaleOptionCreateSchema>;
export type ScaleOptionUpdateInput = z.infer<typeof scaleOptionUpdateSchema>;
