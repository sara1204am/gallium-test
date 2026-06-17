import { z } from 'zod';
import { ORG_CODE_REGEX } from './organization';

const i18nMap = z.record(z.string().min(1).max(2000)).optional().nullable();

export const donationItemCreateSchema = z
  .object({
    code: z.string().regex(ORG_CODE_REGEX, '2-16 chars, A-Z 0-9 dash, starts with letter'),
    name: z.string().min(1).max(200),
    nameTranslations: i18nMap,
    description: z.string().max(20000).optional().nullable(),
    categoryCt: z.string().max(50).optional().nullable(),
    unitCt: z.string().max(50).optional().nullable(),
    icon: z.string().max(100).optional().nullable(),
    color: z.string().regex(/^#([0-9A-Fa-f]{6}|[0-9A-Fa-f]{8})$/).optional().nullable(),
  })
  .strict();

export const donationItemUpdateSchema = donationItemCreateSchema.partial().omit({ code: true }).strict();

export const donationCreateSchema = z
  .object({
    donatedAt: z.string().datetime().optional(),
    notes: z.string().max(20000).optional().nullable(),
    lines: z
      .array(z.object({ donationItemId: z.string().min(1).max(50), quantity: z.number().min(0).max(1000000).default(1) }))
      .min(1)
      .max(100),
  })
  .strict();

export type DonationItemCreateInput = z.infer<typeof donationItemCreateSchema>;
export type DonationItemUpdateInput = z.infer<typeof donationItemUpdateSchema>;
export type DonationCreateInput = z.infer<typeof donationCreateSchema>;
