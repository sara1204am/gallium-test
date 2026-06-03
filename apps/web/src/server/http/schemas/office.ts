import { z } from 'zod';
import { OfficeType } from '@prisma/client';

export const operatingHoursSchema = z.object({
  days: z.string().min(1).max(50),
  openTime: z.string().regex(/^\d{2}:\d{2}$/, 'HH:MM'),
  closeTime: z.string().regex(/^\d{2}:\d{2}$/, 'HH:MM'),
});

const baseFields = {
  name: z.string().max(100).optional(),
  typeId: z.nativeEnum(OfficeType).optional().nullable(),
  icon: z.string().max(50).optional(),
  countryCt: z.string().max(50).optional(),
  address: z.string().max(2000).optional(),
  addressStreet: z.string().max(200).optional().nullable(),
  addressPostalCode: z.string().max(20).optional().nullable(),
  addressCity: z.string().max(100).optional().nullable(),
  addressCountry: z.string().max(100).optional().nullable(),
  regionCt: z.string().max(50).optional(),
  cityCt: z.string().max(50).optional(),
  gpsCoordinates: z.string().max(50).optional(),
  hours: z.array(operatingHoursSchema).max(7).optional().nullable(),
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

export type OperatingHours = z.infer<typeof operatingHoursSchema>;
export type OfficeCreateInput = z.infer<typeof officeCreateSchema>;
export type OfficeUpdateInput = z.infer<typeof officeUpdateSchema>;
export type OfficeMoveInput = z.infer<typeof officeMoveSchema>;
export type OfficeListQuery = z.infer<typeof officeListQuerySchema>;
