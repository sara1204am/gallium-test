// Beneficiary Portal v2 — Zod schemas (validation contract).
// Mirrors v1.0 functional spec §9.1. Reuses `passwordSchema` from auth.
import { z } from 'zod';
import { passwordSchema } from './auth';

export const PORTAL_LOCALES = ['en', 'es', 'fr', 'de', 'it', 'pt', 'ar'] as const;
export const portalLocaleSchema = z.enum(PORTAL_LOCALES);
export type PortalLocale = (typeof PORTAL_LOCALES)[number];

// username: 3–50, letters/numbers/._- (spec §9.1).
export const USERNAME_REGEX = /^[a-zA-Z0-9_.-]+$/;
export const usernameSchema = z
  .string()
  .min(3, 'Username must be at least 3 characters.')
  .max(50, 'Username must be at most 50 characters.')
  .regex(USERNAME_REGEX, 'Use only letters, numbers, and . _ -');

// phone: optional, +?[\d\s\-()]{7,20} (spec §9.1).
export const PHONE_REGEX = /^\+?[\d\s\-()]{7,20}$/;
export const phoneSchema = z.string().regex(PHONE_REGEX, 'Enter a valid phone number.');

const emailSchema = z.string().email('Enter a valid email.').max(254);

// ── Auth ──────────────────────────────────────────────────────────────────
export const portalSignupSchema = z.object({
  firstName: z.string().min(1).max(255),
  lastName: z.string().min(1).max(255),
  email: emailSchema,
  username: usernameSchema,
  password: passwordSchema,
  locale: portalLocaleSchema.default('en'),
  dataConsent: z.literal(true, { errorMap: () => ({ message: 'You must accept to continue.' }) }),
});
export type PortalSignupInput = z.infer<typeof portalSignupSchema>;

export const portalSignupInvitedSchema = z.object({
  invitationCode: z.string().min(8),
  username: usernameSchema,
  password: passwordSchema,
});
export type PortalSignupInvitedInput = z.infer<typeof portalSignupInvitedSchema>;

export const portalLoginSchema = z.object({
  usernameOrEmail: z.string().min(1, 'Enter your username or email.'),
  password: z.string().min(1, 'Enter your password.'),
  remember: z.boolean().optional().default(false),
});
export type PortalLoginInput = z.infer<typeof portalLoginSchema>;

export const portalForgotPasswordSchema = z.object({ email: emailSchema });
export type PortalForgotPasswordInput = z.infer<typeof portalForgotPasswordSchema>;

export const portalResetPasswordSchema = z
  .object({
    token: z.string().min(16),
    newPassword: passwordSchema,
    confirmPassword: z.string(),
  })
  .refine((d) => d.newPassword === d.confirmPassword, {
    message: "Passwords don't match.",
    path: ['confirmPassword'],
  });
export type PortalResetPasswordInput = z.infer<typeof portalResetPasswordSchema>;

export const portalChangePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, 'Enter your current password.'),
    newPassword: passwordSchema,
    confirmPassword: z.string(),
  })
  .refine((d) => d.newPassword === d.confirmPassword, {
    message: "Passwords don't match.",
    path: ['confirmPassword'],
  });
export type PortalChangePasswordInput = z.infer<typeof portalChangePasswordSchema>;

export const portalVerifyEmailSchema = z.object({ token: z.string().min(4), email: emailSchema.optional() });
export const portalResendVerificationSchema = z.object({ email: emailSchema });

// ── Onboarding (3 steps) ────────────────────────────────────────────────────
export const onboardingAddressSchema = z.object({
  addressStreet: z.string().min(1, 'Street is required.').max(255),
  addressCity: z.string().max(100).optional(),
  addressState: z.string().max(100).optional(),
  addressPostalCode: z.string().max(20).optional(),
  addressCountryCt: z.string().max(50).optional(),
});

export const emergencyContactSchema = z.object({
  name: z.string().min(1, 'Name is required.').max(255),
  relation: z.string().min(1, 'Relationship is required.').max(100),
  phone: phoneSchema,
  email: emailSchema.optional().or(z.literal('')),
});
export type EmergencyContactInput = z.infer<typeof emergencyContactSchema>;

// Max 5 emergency contacts (spec §9.1).
export const emergencyContactsSchema = z.array(emergencyContactSchema).max(5, 'Up to 5 contacts.');

export const onboardingPreferencesSchema = z.object({
  preferredLanguage: portalLocaleSchema.optional(),
  timezone: z.string().max(64).optional(),
  occupation: z.string().max(120).optional(),
  maritalStatusCt: z.string().max(50).optional(),
  educationLevelCt: z.string().max(50).optional(),
});

export const onboardingCompleteSchema = onboardingAddressSchema
  .merge(onboardingPreferencesSchema)
  .extend({ emergencyContacts: emergencyContactsSchema });
export type OnboardingCompleteInput = z.infer<typeof onboardingCompleteSchema>;

// ── Profile (self-editable whitelist) ─────────────────────────────────────────
export const updateProfileSchema = z
  .object({
    phone: phoneSchema.optional().or(z.literal('')),
    preferredLanguage: portalLocaleSchema.optional(),
    timezone: z.string().max(64).optional(),
    occupation: z.string().max(120).optional(),
    maritalStatusCt: z.string().max(50).optional(),
    educationLevelCt: z.string().max(50).optional(),
    addressStreet: z.string().max(255).optional(),
    addressCity: z.string().max(100).optional(),
    addressState: z.string().max(100).optional(),
    addressPostalCode: z.string().max(20).optional(),
    addressCountryCt: z.string().max(50).optional(),
  })
  .strict();
export type UpdateProfileInput = z.infer<typeof updateProfileSchema>;

export const emailChangeRequestSchema = z.object({ newEmail: emailSchema });
export const emailChangeConfirmSchema = z.object({ code: z.string().length(6, 'Enter the 6-digit code.') });

// ── Documents ─────────────────────────────────────────────────────────────
export const DOCUMENT_MAX_BYTES = 10 * 1024 * 1024; // 10MB (spec §9.1)
export const DOCUMENT_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'] as const;
export const documentUploadMetaSchema = z.object({
  categoryCt: z.string().min(1, 'Choose a category.'),
  name: z.string().min(1).max(255),
  notes: z.string().max(300).optional(),
});
export type DocumentUploadMetaInput = z.infer<typeof documentUploadMetaSchema>;

// ── Help / tickets ──────────────────────────────────────────────────────────
export const TICKET_PRIORITIES = ['LOW', 'MEDIUM', 'HIGH'] as const;
export const ticketCreateSchema = z.object({
  subject: z.string().min(3, 'Subject must be at least 3 characters.').max(255),
  categoryCt: z.string().optional(),
  priority: z.enum(TICKET_PRIORITIES).default('MEDIUM'),
  body: z.string().min(10, 'Describe your issue (min 10 characters).').max(5000),
});
export type TicketCreateInput = z.infer<typeof ticketCreateSchema>;

export const ticketReplySchema = z.object({ body: z.string().min(1).max(5000) });

// ── FAQ ──────────────────────────────────────────────────────────────────
export const faqVoteSchema = z.object({ faqId: z.string().min(1), helpful: z.boolean() });

// ── Assistant (read-only) ──────────────────────────────────────────────────
const assistantHistoryMessageSchema = z.object({
  role: z.enum(['user', 'assistant']),
  content: z.string().min(1).max(5000),
});

export const assistantChatSchema = z.object({
  message: z.string().min(1).max(5000),
  /** Conversation history (last ≤20 messages). */
  history: z.array(assistantHistoryMessageSchema).max(20).optional().default([]),
});
export type AssistantChatInput = z.infer<typeof assistantChatSchema>;

export const assistantFeedbackSchema = z.object({
  logId: z.string().min(1),
  feedback: z.enum(['up', 'down']),
});
export type AssistantFeedbackInput = z.infer<typeof assistantFeedbackSchema>;

// ── Settings ────────────────────────────────────────────────────────────────
export const PORTAL_THEME_MODES = ['light', 'dark', 'system'] as const;
export const settingsAppearanceSchema = z.object({
  theme: z.enum(PORTAL_THEME_MODES).optional(),
  preferredLanguage: portalLocaleSchema.optional(),
  timezone: z.string().max(64).optional(),
});
export const settingsNotificationsSchema = z.object({
  formAssigned: z.boolean(),
  docApproved: z.boolean(),
  docNeedsAttention: z.boolean(),
  ticketReplied: z.boolean(),
  announcements: z.boolean(),
});
export type SettingsNotificationsInput = z.infer<typeof settingsNotificationsSchema>;

// ── Staff-side ──────────────────────────────────────────────────────────────
export const staffCreatePortalAccountSchema = z.object({
  beneficiaryId: z.string().min(1),
  username: usernameSchema,
  sendCredentialsTo: emailSchema,
});
export type StaffCreatePortalAccountInput = z.infer<typeof staffCreatePortalAccountSchema>;

export const staffSendInvitationSchema = z.object({
  beneficiaryId: z.string().min(1),
  email: emailSchema,
});

// Bulk invitations: ≤100 beneficiaries per batch (spec §9.5).
export const staffBulkInvitationSchema = z.object({
  beneficiaryIds: z.array(z.string().min(1)).min(1).max(100, 'Up to 100 beneficiaries per batch.'),
});
export type StaffBulkInvitationInput = z.infer<typeof staffBulkInvitationSchema>;
