import { z } from 'zod';

/** Código inmutable: 2–16 chars, empieza por mayúscula, luego A-Z/0-9/guion. */
export const ORG_CODE_REGEX = /^[A-Z][A-Z0-9-]{1,15}$/;

const i18nMap = z.record(z.string().min(1).max(2000)).optional().nullable();
const hexColor = z
  .string()
  .regex(/^#([0-9A-Fa-f]{6}|[0-9A-Fa-f]{8})$/, 'hex color')
  .optional()
  .nullable();

const orgBaseFields = {
  name: z.string().min(1).max(200),
  nameTranslations: i18nMap,
  description: z.string().max(20000).optional().nullable(),
  descriptionTranslations: i18nMap,
  icon: z.string().max(100).optional().nullable(),
  color: hexColor,
};

export const orgCreateSchema = z
  .object({
    code: z.string().regex(ORG_CODE_REGEX, '2-16 chars, A-Z 0-9 dash, starts with letter'),
    ...orgBaseFields,
  })
  .strict();

// code intencionalmente NO actualizable (inmutable).
export const orgUpdateSchema = z
  .object({
    status: z.boolean().optional(),
    name: z.string().min(1).max(200).optional(),
    nameTranslations: i18nMap,
    description: z.string().max(20000).optional().nullable(),
    descriptionTranslations: i18nMap,
    icon: z.string().max(100).optional().nullable(),
    color: hexColor,
  })
  .strict();

export const orgListQuerySchema = z.object({
  cursor: z.string().optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50),
  search: z.string().max(100).optional(),
});

// ── Joins ─────────────────────────────────────────────────────────────────────
export const linkAttachSchema = z.object({ targetId: z.string().min(1).max(50) }).strict();

export const linkReorderSchema = z
  .object({
    items: z
      .array(z.object({ id: z.string().min(1).max(50), sortOrder: z.number().int().min(0) }))
      .min(1)
      .max(500),
  })
  .strict();

export const linkToggleSchema = z.object({ enabled: z.boolean() }).strict();

export type OrgCreateInput = z.infer<typeof orgCreateSchema>;
export type OrgUpdateInput = z.infer<typeof orgUpdateSchema>;
export type OrgListQuery = z.infer<typeof orgListQuerySchema>;
export type LinkReorderInput = z.infer<typeof linkReorderSchema>;
