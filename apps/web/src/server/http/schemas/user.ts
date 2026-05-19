import { z } from 'zod';
import { passwordSchema } from '@ga10/shared';

export const updateProfileSchema = z
  .object({
    firstName: z.string().min(1).max(100).optional(),
    lastName: z.string().min(1).max(100).optional(),
  })
  .strict();
export type UpdateProfileInput = z.infer<typeof updateProfileSchema>;

export const setPreferenceSchema = z
  .object({
    type: z.enum(['theme', 'language']),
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

export const PROFILE_PHOTO_MAX_BYTES = 5 * 1024 * 1024;
export const PROFILE_PHOTO_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;
