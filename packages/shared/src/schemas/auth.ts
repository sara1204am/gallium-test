import { z } from 'zod';

export const PASSWORD_MIN_LENGTH = 12;
export const PASSWORD_REGEX_NUMBER = /[0-9]/;
export const PASSWORD_REGEX_SYMBOL = /[!@#$%^&*()\-_=+[\]{};':",.<>/?`~\\|]/;

export const passwordSchema = z
  .string()
  .min(PASSWORD_MIN_LENGTH, 'Password must be at least 12 characters.')
  .max(255)
  .regex(PASSWORD_REGEX_NUMBER, 'Password must contain at least one number.')
  .regex(PASSWORD_REGEX_SYMBOL, 'Password must contain at least one symbol.');

export const loginSchema = z.object({
  email: z.string().email('Enter a valid email.').max(255),
  password: z.string().min(1, 'Password is required.').max(255),
});
export type LoginFormValues = z.infer<typeof loginSchema>;

export const signupSchema = z.object({
  firstName: z.string().max(100).optional(),
  lastName:  z.string().max(100).optional(),
  email:     z.string().email('Enter a valid email.').max(255),
  password:  passwordSchema,
});
export type SignupFormValues = z.infer<typeof signupSchema>;

export const forgotPasswordSchema = z.object({
  email: z.string().email('Enter a valid email.').max(255),
});
export type ForgotPasswordFormValues = z.infer<typeof forgotPasswordSchema>;

export const resetPasswordSchema = z
  .object({
    password: passwordSchema,
    confirm:  z.string().min(1, 'Please confirm your password.'),
  })
  .refine((d) => d.password === d.confirm, {
    message: 'Passwords do not match.',
    path: ['confirm'],
  });
export type ResetPasswordFormValues = z.infer<typeof resetPasswordSchema>;

export const portalEmailSchema = z.object({
  email: z.string().email('Enter a valid email.').max(255),
});
export type PortalEmailFormValues = z.infer<typeof portalEmailSchema>;
