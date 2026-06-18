import { z } from 'zod';

// ── Enrollment ────────────────────────────────────────────────────────────────
export const enrollmentCreateSchema = z
  .object({
    centerId: z.string().min(1).max(50),
    enrollmentReasonCode: z.string().max(50).optional().nullable(),
    recommendedBy: z.string().max(255).optional().nullable(),
    notes: z.string().max(20000).optional().nullable(),
  })
  .strict();

export const enrollmentUpdateSchema = z
  .object({
    recommendedBy: z.string().max(255).optional().nullable(),
    notes: z.string().max(20000).optional().nullable(),
  })
  .strict();

export const enrollmentCloseSchema = z
  .object({
    reason: z.string().max(500).optional().nullable(),
    closureReasonCode: z.string().max(50).optional().nullable(),
  })
  .strict();

// ── Enrollment notes ──────────────────────────────────────────────────────────
export const enrollmentNoteCreateSchema = z.object({ body: z.string().min(1).max(20000) }).strict();
export const enrollmentNoteUpdateSchema = z.object({ body: z.string().min(1).max(20000) }).strict();

// ── Case lifecycle ──────────────────────────────────────────────────────────--
export const caseCloseSchema = z.object({ reason: z.string().max(500).optional().nullable() }).strict();
export const caseActionSchema = z.object({ reason: z.string().max(500).optional().nullable() }).strict();

// ── Quick search ────────────────────────────────────────────────────────────--
export const beneficiarySearchSchema = z.object({
  q: z.string().min(1).max(100),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

// ── Engagement / pathways ─────────────────────────────────────────────────────
export const engagementCreateSchema = z
  .object({ pathwayId: z.string().min(1).max(50), notes: z.string().max(20000).optional().nullable() })
  .strict();

export const engagementCloseSchema = z
  .object({ notes: z.string().max(20000).optional().nullable() })
  .strict();

// Action discriminators (combinan acciones bajo un PATCH/POST para reducir rutas).
export const enrollmentActionSchema = z
  .object({
    action: z.enum(['close', 'reenroll', 'update']),
    reason: z.string().max(500).optional().nullable(),
    closureReasonCode: z.string().max(50).optional().nullable(),
    recommendedBy: z.string().max(255).optional().nullable(),
    notes: z.string().max(20000).optional().nullable(),
  })
  .strict();

export const caseActionBodySchema = z
  .object({
    action: z.enum(['close', 'reopen', 'archive', 'unarchive']),
    reason: z.string().max(500).optional().nullable(),
  })
  .strict();

export const engagementActionSchema = z
  .object({ action: z.literal('close'), notes: z.string().max(20000).optional().nullable() })
  .strict();

export type EnrollmentCreateInput = z.infer<typeof enrollmentCreateSchema>;
export type EnrollmentUpdateInput = z.infer<typeof enrollmentUpdateSchema>;
export type EngagementCreateInput = z.infer<typeof engagementCreateSchema>;
export type BeneficiarySearchInput = z.infer<typeof beneficiarySearchSchema>;
