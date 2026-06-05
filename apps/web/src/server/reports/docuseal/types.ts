import { z } from 'zod';

// Minimal, tolerant schema for the inbound DocuSeal webhook. We only validate
// the fields we consume; unknown fields are allowed (DocuSeal may add more).
export const docusealWebhookSchema = z.object({
  event_type: z.string(),
  data: z.object({
    id: z.union([z.string(), z.number()]),
    documents: z
      .array(z.object({ name: z.string().optional(), url: z.string().url() }))
      .optional(),
    audit_log_url: z.string().url().optional(),
  }),
});

export type DocusealWebhookPayload = z.infer<typeof docusealWebhookSchema>;

// Maps a DocuSeal event_type onto our ReportSignature.status terminal values.
export function mapEventToStatus(
  eventType: string,
): 'signed' | 'declined' | 'expired' | null {
  switch (eventType) {
    case 'submission.completed':
    case 'form.completed':
      return 'signed';
    case 'submission.declined':
    case 'form.declined':
      return 'declined';
    case 'submission.expired':
    case 'form.expired':
      return 'expired';
    default:
      return null;
  }
}
