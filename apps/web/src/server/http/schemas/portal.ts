import { z } from 'zod';

export const requestMagicLinkSchema = z.object({
  email: z.string().email().max(254),
}).strict();
export type RequestMagicLinkInput = z.infer<typeof requestMagicLinkSchema>;

export const verifyMagicLinkSchema = z.object({
  token: z.string().min(32).max(128).regex(/^[a-f0-9]+$/),
}).strict();
export type VerifyMagicLinkInput = z.infer<typeof verifyMagicLinkSchema>;

export const verifyOtpSchema = z.object({
  code: z.string().regex(/^\d{6}$/),
}).strict();
export type VerifyOtpInput = z.infer<typeof verifyOtpSchema>;

export const adminCreatePortalAccountSchema = z.object({
  beneficiaryId: z.string().min(1).max(50),
  email: z.string().email().max(254),
  phone: z
    .string()
    .regex(/^\+?[0-9 ()-]{6,32}$/)
    .optional(),
}).strict();
export type AdminCreatePortalAccountInput = z.infer<typeof adminCreatePortalAccountSchema>;

export const adminSetStatusSchema = z.object({
  status: z.enum(['active', 'suspended']),
}).strict();
export type AdminSetStatusInput = z.infer<typeof adminSetStatusSchema>;
