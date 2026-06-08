import { z } from 'zod';
import { passwordSchema } from '@ga10/shared';

// Phone: optional contact field. Mirrors the prototype rule
// (digits, spaces and + ( ) - . only, min 6 chars). `null` clears the field.
export const PHONE_REGEX = /^[+]?[\d\s().-]{6,}$/;

// Birth date as a calendar string `YYYY-MM-DD`. Rejects unparseable dates,
// years before 1900, and any date in the future. `null` clears the field.
const birthDateString = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((s) => {
    const d = new Date(`${s}T00:00:00Z`);
    return !Number.isNaN(d.getTime()) && d.getUTCFullYear() >= 1900;
  })
  .refine((s) => new Date(`${s}T00:00:00Z`) <= new Date());

export const updateProfileSchema = z
  .object({
    firstName: z.string().min(1).max(100).optional(),
    lastName: z.string().min(1).max(100).optional(),
    address: z.string().max(255).nullable().optional(),
    phone: z.string().max(150).regex(PHONE_REGEX).nullable().optional(),
    birthDate: birthDateString.nullable().optional(),
  })
  .strict();
export type UpdateProfileInput = z.infer<typeof updateProfileSchema>;

export const setPreferenceSchema = z
  .object({
    type: z.enum(['theme', 'language', 'mode']),
    value: z.string().min(1).max(50),
  })
  .strict();
export type SetPreferenceInput = z.infer<typeof setPreferenceSchema>;

export const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1).max(255),
    newPassword: passwordSchema,
  })
  .strict();
export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;

export const deletePasskeySchema = z
  .object({
    currentPassword: z.string().min(1).max(255),
  })
  .strict();
export type DeletePasskeyInput = z.infer<typeof deletePasskeySchema>;

export const PROFILE_PHOTO_MAX_BYTES = 5 * 1024 * 1024;
export const PROFILE_PHOTO_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;
