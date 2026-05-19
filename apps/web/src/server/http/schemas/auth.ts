import { z } from 'zod';
import { passwordSchema } from '@ga10/shared';

export const loginInputSchema = z
  .object({
    email: z.string().email().max(255),
    password: z.string().min(1).max(255),
  })
  .strict();
export type LoginInput = z.infer<typeof loginInputSchema>;

// Refresh body is empty — the refresh token is read from the cookie.
export const refreshInputSchema = z.object({}).strict();

export const signupInputSchema = z
  .object({
    email: z.string().email().max(255),
    password: passwordSchema,
    firstName: z.string().min(1).max(100).optional(),
    lastName: z.string().min(1).max(100).optional(),
  })
  .strict();
export type SignupInput = z.infer<typeof signupInputSchema>;

export const forgotPasswordInputSchema = z
  .object({ email: z.string().email().max(255) })
  .strict();
export type ForgotPasswordInput = z.infer<typeof forgotPasswordInputSchema>;

export const resetPasswordInputSchema = z
  .object({
    token: z.string().min(64).max(128),
    password: passwordSchema,
  })
  .strict();
export type ResetPasswordInput = z.infer<typeof resetPasswordInputSchema>;
