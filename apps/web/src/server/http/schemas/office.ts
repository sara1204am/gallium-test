import { z } from 'zod';

const baseFields = {
  name: z.string().max(100).optional(),
  typeId: z.string().max(50).optional(),
  icon: z.string().max(50).optional(),
  countryCt: z.string().max(50).optional(),
  address: z.string().max(2000).optional(),
  regionCt: z.string().max(50).optional(),
  cityCt: z.string().max(50).optional(),
  gpsCoordinates: z.string().max(50).optional(),
  hours: z.string().max(50).optional(),
  phone: z.string().max(100).optional(),
  notes: z.string().max(10000).optional(),
};

export const officeCreateSchema = z
  .object({
    code: z.string().min(1).max(50).regex(/^[a-zA-Z0-9_-]+$/, 'Letters, numbers, hyphens, underscores only'),
    parentId: z.string().uuid().optional(),
    ...baseFields,
  })
  .strict();

export const officeUpdateSchema = z
  .object({
    code: z.string().min(1).max(50).regex(/^[a-zA-Z0-9_-]+$/).optional(),
    status: z.boolean().optional(),
    ...baseFields,
  })
  .strict();

export const officeMoveSchema = z
  .object({
    parentId: z.string().uuid().nullable(),
  })
  .strict();

export const officeListQuerySchema = z.object({
  tree: z.coerce.boolean().optional(),
  cursor: z.string().optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50),
  search: z.string().max(100).optional(),
});

export type OfficeCreateInput = z.infer<typeof officeCreateSchema>;
export type OfficeUpdateInput = z.infer<typeof officeUpdateSchema>;
export type OfficeMoveInput = z.infer<typeof officeMoveSchema>;
export type OfficeListQuery = z.infer<typeof officeListQuerySchema>;
