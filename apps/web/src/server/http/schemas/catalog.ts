import { z } from 'zod';
import { objectFieldSchema } from '@ga10/shared';

const SUPPORTED_LOCALES = ['en', 'es', 'fr', 'pt', 'de', 'it', 'ar'] as const;

const translationsSchema = z
  .record(z.enum(SUPPORTED_LOCALES), z.string().max(5000))
  .optional();

export const catalogCreateSchema = z
  .object({
    code: z.string().min(1).max(100).regex(/^[a-z0-9_-]+$/, 'Lowercase letters, numbers, hyphens, underscores only'),
    name: z.string().max(255).optional(),
    nameTranslations: translationsSchema,
    description: z.string().max(5000).optional(),
    descriptionTranslations: translationsSchema,
    officeId: z.string().min(1).max(50).optional(),
    sourceLang: z.enum(SUPPORTED_LOCALES).optional(),
    parentCatalogId: z.string().min(1).max(50).nullable().optional(),
    sortOrder: z.coerce.number().int().min(0).optional(),
    icon: z.string().max(50).nullable().optional(),
  })
  .strict();

export const catalogUpdateSchema = z
  .object({
    name: z.string().max(255).optional(),
    nameTranslations: translationsSchema,
    description: z.string().max(5000).optional(),
    descriptionTranslations: translationsSchema,
    officeId: z.string().min(1).max(50).nullable().optional(),
    sourceLang: z.enum(SUPPORTED_LOCALES).optional(),
    parentCatalogId: z.string().min(1).max(50).nullable().optional(),
    sortOrder: z.coerce.number().int().min(0).optional(),
    icon: z.string().max(50).nullable().optional(),
  })
  .strict();

export const catalogDepSchema = z
  .object({ parentId: z.string().min(1).max(50) })
  .strict();

const itemTranslationsSchema = z
  .record(z.enum(SUPPORTED_LOCALES), z.string().max(5000))
  .optional();

export const itemCreateSchema = z
  .object({
    code: z.string().min(1).max(100).regex(/^[a-zA-Z0-9_-]+$/),
    label: z.string().max(255).optional(),
    labelTranslations: itemTranslationsSchema,
    parentItemId: z.string().min(1).max(50).optional(),
    sortOrder: z.coerce.number().int().min(0).optional(),
    objectField: objectFieldSchema,
    sourceLang: z.enum(SUPPORTED_LOCALES).optional(),
  })
  .strict();

export const itemUpdateSchema = z
  .object({
    code: z.string().min(1).max(100).regex(/^[a-zA-Z0-9_-]+$/).optional(),
    label: z.string().max(255).optional(),
    labelTranslations: itemTranslationsSchema,
    parentItemId: z.string().min(1).max(50).nullable().optional(),
    sortOrder: z.coerce.number().int().min(0).optional(),
    active: z.boolean().optional(),
    objectField: objectFieldSchema,
    sourceLang: z.enum(SUPPORTED_LOCALES).optional(),
  })
  .strict();

export const itemListQuerySchema = z.object({
  parentItemId: z.string().min(1).max(50).optional(),
  activeOnly: z.coerce.boolean().default(false),
});

export const catalogTranslateSchema = z
  .object({
    catalogId: z.string().min(1).max(50).optional(),
    field: z.enum(['name', 'description', 'label']),
    sourceLang: z.enum(SUPPORTED_LOCALES),
    text: z.string().min(1).max(4000),
    targetLocales: z.array(z.enum(SUPPORTED_LOCALES)).min(1),
    context: z.string().max(200).optional(),
  })
  .strict();

export const catalogSuggestSchema = z
  .object({
    field: z.enum(['name', 'description', 'label']),
    lang: z.enum(SUPPORTED_LOCALES),
    currentText: z.string().max(4000).optional(),
    context: z.string().max(200).optional(),
    count: z.coerce.number().int().min(1).max(5).default(3),
  })
  .strict();

export const catalogImportSchema = z
  .object({
    catalogId: z.string().min(1).max(50),
    csvContent: z.string().optional(),
    rows: z.array(z.record(z.string(), z.unknown())).optional(),
    columnMapping: z.record(z.string(), z.string()),
    updateExisting: z.boolean().default(false),
    aiTranslate: z.boolean().default(false),
    sourceLang: z.enum(SUPPORTED_LOCALES).optional(),
    dryRun: z.boolean().default(true),
  })
  .strict()
  .refine((d) => d.csvContent || (d.rows && d.rows.length > 0), {
    message: 'Either csvContent or rows must be provided',
  });

export const catalogExportSchema = z
  .object({
    catalogIds: z.array(z.string().min(1).max(50)).min(1).max(50),
    format: z.enum(['csv', 'xlsx', 'json']),
    includeTranslations: z.boolean().default(true),
    includeHierarchy: z.boolean().default(true),
    includeInactive: z.boolean().default(false),
    includeMetadata: z.boolean().default(false),
    combined: z.boolean().default(false),
  })
  .strict();

export const catalogBulkSchema = z
  .object({
    catalogId: z.string().min(1).max(50),
    itemIds: z.array(z.string().min(1).max(50)).min(1),
    action: z.enum(['activate', 'deactivate', 'delete', 'translate']),
    sourceLang: z.enum(SUPPORTED_LOCALES).optional(),
  })
  .strict();

export const catalogReorderSchema = z
  .object({
    catalogId: z.string().min(1).max(50),
    items: z.array(z.object({ id: z.string().min(1).max(50), sortOrder: z.number().int().min(0) })),
  })
  .strict();

export const catalogCloneSchema = z
  .object({
    catalogId: z.string().min(1).max(50),
    newCode: z.string().min(1).max(100).regex(/^[a-z0-9_-]+$/, 'Lowercase letters, numbers, hyphens, underscores only'),
    newName: z.string().max(255).optional(),
  })
  .strict();

// Tree: reorder + AI item flows
export const catalogReorderTreeSchema = z
  .object({
    nodes: z
      .array(
        z.object({
          id: z.string().min(1).max(50),
          parentCatalogId: z.string().min(1).max(50).nullable(),
          sortOrder: z.number().int().min(0),
        }),
      )
      .min(1),
  })
  .strict();

export const catalogSuggestItemsSchema = z
  .object({
    catalogId: z.string().min(1).max(50),
    parentItemId: z.string().min(1).max(50).optional(),
    count: z.coerce.number().int().min(1).max(20).default(5),
    targetLocales: z.array(z.enum(SUPPORTED_LOCALES)).min(1),
  })
  .strict();

export const catalogSortItemsSchema = z
  .object({
    catalogId: z.string().min(1).max(50),
    hint: z.string().max(300).optional(),
  })
  .strict();

export type CatalogReorderTreeInput = z.infer<typeof catalogReorderTreeSchema>;
export type CatalogSuggestItemsInput = z.infer<typeof catalogSuggestItemsSchema>;
export type CatalogSortItemsInput = z.infer<typeof catalogSortItemsSchema>;
export type CatalogCreateInput = z.infer<typeof catalogCreateSchema>;
export type CatalogUpdateInput = z.infer<typeof catalogUpdateSchema>;
export type ItemCreateInput = z.infer<typeof itemCreateSchema>;
export type ItemUpdateInput = z.infer<typeof itemUpdateSchema>;
export type CatalogTranslateInput = z.infer<typeof catalogTranslateSchema>;
export type CatalogSuggestInput = z.infer<typeof catalogSuggestSchema>;
export type CatalogImportInput = z.infer<typeof catalogImportSchema>;
export type CatalogExportInput = z.infer<typeof catalogExportSchema>;
export type CatalogBulkInput = z.infer<typeof catalogBulkSchema>;
export type CatalogReorderInput = z.infer<typeof catalogReorderSchema>;
export type CatalogCloneInput = z.infer<typeof catalogCloneSchema>;
