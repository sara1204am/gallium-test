import { z } from 'zod';

// ─── Contact schemas ──────────────────────────────────────────────────────────

const emailEntry = z.string().email().max(100);
const phoneEntry = z.string().max(50);

export const addressBookCreateSchema = z.object({
  firstName: z.string().min(1).max(50),
  lastName: z.string().min(1).max(50),
  email: z.string().email().max(100).optional(),
  phone: z.string().max(50).optional(),
  emails: z.array(emailEntry).max(10).optional(),
  phones: z.array(phoneEntry).max(10).optional(),
  organization: z.string().max(150).optional(),
  linkedEntityType: z.string().max(50).optional(),
  linkedEntityId: z.string().max(50).optional(),
  address: z.string().max(500).optional(),
  contactTypeCt: z.string().max(50).optional(),
  officeId: z.string().max(50).optional(),
  jobCt: z.string().max(50).optional(),
  notes: z.string().max(2000).optional(),
  // v2 fields
  tags: z.array(z.string().max(50)).max(20).optional(),
  languagePref: z.string().max(50).optional(),
  accessibilityNotes: z.string().max(1000).optional(),
  consentGiven: z.boolean().optional(),
  consentDate: z.coerce.date().optional(),
});

export const addressBookUpdateSchema = addressBookCreateSchema
  .extend({ status: z.boolean().optional() })
  .partial()
  .refine((v) => Object.keys(v).length > 0, { message: 'at least one field required' });

export const addressBookQuerySchema = z.object({
  cursor: z.string().max(50).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  search: z.string().max(100).optional(),
  officeId: z.string().max(50).optional(),
  // v2 filters
  tags: z.string().optional().transform((v) => v ? v.split(',').filter(Boolean) : undefined),
  contactTypeCt: z.string().max(50).optional(),
  status: z.enum(['true', 'false']).optional().transform((v) => v === undefined ? undefined : v === 'true'),
  overdue: z.enum(['true', 'false']).optional().transform((v) => v === undefined ? undefined : v === 'true'),
  consentGiven: z.enum(['true', 'false']).optional().transform((v) => v === undefined ? undefined : v === 'true'),
  hasEmail: z.enum(['true', 'false']).optional().transform((v) => v === undefined ? undefined : v === 'true'),
  hasPhone: z.enum(['true', 'false']).optional().transform((v) => v === undefined ? undefined : v === 'true'),
});

// ─── Export schemas ───────────────────────────────────────────────────────────

export const exportFormatSchema = z.enum(['csv', 'xlsx', 'vcf', 'json', 'gmail-csv', 'outlook-csv']);

export const contactExportQuerySchema = z.object({
  format: exportFormatSchema.default('csv'),
  officeId: z.string().max(50).optional(),
  search: z.string().max(100).optional(),
  tags: z.string().optional().transform((v) => v ? v.split(',').filter(Boolean) : undefined),
  contactTypeCt: z.string().max(50).optional(),
  ids: z.string().optional().transform((v) => v ? v.split(',').filter(Boolean) : undefined),
});

// ─── Import schemas ───────────────────────────────────────────────────────────

export const importFormatSchema = z.enum(['csv', 'xlsx', 'vcf', 'json']);

export const importPreviewSchema = z.object({
  format: importFormatSchema,
  officeId: z.string().max(50).optional(),
  encoding: z.string().max(20).default('utf-8'),
});

export const importConfirmSchema = z.object({
  rows: z.array(
    z.object({
      firstName: z.string().min(1).max(50),
      lastName: z.string().min(1).max(50),
      email: z.string().email().max(100).optional().or(z.literal('')).transform((v) => v || undefined),
      phone: z.string().max(50).optional(),
      organization: z.string().max(150).optional(),
      address: z.string().max(500).optional(),
      contactTypeCt: z.string().max(50).optional(),
      officeId: z.string().max(50).optional(),
      notes: z.string().max(2000).optional(),
      tags: z.array(z.string().max(50)).max(20).optional(),
      languagePref: z.string().max(50).optional(),
      createdBy: z.string().max(50).optional(),
    }),
  ).max(5000),
  strategy: z.enum(['skip', 'overwrite', 'merge']).default('skip'),
  officeId: z.string().max(50).optional(),
});

// ─── Saved search schemas ─────────────────────────────────────────────────────

export const savedSearchCreateSchema = z.object({
  name: z.string().min(1).max(100),
  filters: z.object({
    search: z.string().optional(),
    tags: z.array(z.string()).optional(),
    contactTypeCt: z.string().optional(),
    status: z.boolean().optional(),
    overdue: z.boolean().optional(),
    consentGiven: z.boolean().optional(),
    officeId: z.string().optional(),
  }),
  officeId: z.string().max(50).optional(),
});

// ─── Merge schema ─────────────────────────────────────────────────────────────

export const mergeContactsSchema = z.object({
  targetId: z.string().min(1).max(50),
  sourceId: z.string().min(1).max(50),
}).refine((v) => v.targetId !== v.sourceId, { message: 'targetId and sourceId must be different' });

// ─── Comms log schemas ────────────────────────────────────────────────────────

export const commsLogCreateSchema = z.object({
  actionType: z.enum(['email', 'sms', 'whatsapp', 'call', 'note', 'meeting']),
  direction: z.enum(['inbound', 'outbound']).optional(),
  subject: z.string().max(255).optional(),
  body: z.string().max(5000).optional(),
});

// ─── Send email / SMS schemas ─────────────────────────────────────────────────

export const sendEmailSchema = z.object({
  to: z.string().email().max(254),
  subject: z.string().min(1).max(255),
  body: z.string().min(1).max(10000),
  replyTo: z.string().email().optional(),
});

export const sendSmsSchema = z.object({
  to: z.string().min(5).max(20),
  body: z.string().min(1).max(1600),
});

// ─── Relationship schemas ─────────────────────────────────────────────────────

export const relationshipCreateSchema = z.object({
  toId: z.string().max(50),
  relationshipType: z.string().min(1).max(50),
});

// ─── Enrichment schema ────────────────────────────────────────────────────────

export const enrichContactSchema = z.object({
  provider: z.enum(['hunter', 'clearbit', 'pdl']).default('hunter'),
});

// ─── Inferred types ───────────────────────────────────────────────────────────

export type AddressBookCreateInput = z.infer<typeof addressBookCreateSchema>;
export type AddressBookUpdateInput = z.infer<typeof addressBookUpdateSchema>;
export type AddressBookQuery = z.infer<typeof addressBookQuerySchema>;
export type ContactExportQuery = z.infer<typeof contactExportQuerySchema>;
export type ImportPreviewInput = z.infer<typeof importPreviewSchema>;
export type ImportConfirmInput = z.infer<typeof importConfirmSchema>;
export type SavedSearchCreateInput = z.infer<typeof savedSearchCreateSchema>;
export type MergeContactsInput = z.infer<typeof mergeContactsSchema>;
export type CommsLogCreateInput = z.infer<typeof commsLogCreateSchema>;
export type SendEmailInput = z.infer<typeof sendEmailSchema>;
export type SendSmsInput = z.infer<typeof sendSmsSchema>;
export type RelationshipCreateInput = z.infer<typeof relationshipCreateSchema>;
export type ExportFormat = z.infer<typeof exportFormatSchema>;
