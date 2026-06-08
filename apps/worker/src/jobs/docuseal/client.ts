import docuseal from '@docuseal/api';
import type { CreateSubmissionFromPdfData } from '@docuseal/api';
import { env } from '../../env';

let configured = false;
function ensureConfigured(): void {
  if (configured) return;
  docuseal.configure({ key: env.DOCUSEAL_API_KEY ?? '', url: env.DOCUSEAL_URL });
  configured = true;
}

export interface DocusealFieldInput {
  area: { x: number; y: number; w: number; h: number; page: number };
  /** Human-readable label/role shown to the signer (DocuSeal field `title`). */
  role: string;
  required: boolean;
}

export interface CreateSubmissionInput {
  name: string;
  pdfBase64: string;
  submitterEmail: string;
  submitterName: string;
  completedRedirectUrl: string;
  /** When set, a `signature` field is placed on the document so DocuSeal renders
   *  the "Sign here" widget. Omitted → flat document with no signature widget. */
  field?: DocusealFieldInput;
}

export interface CreateSubmissionResult {
  submissionId: string;
  signUrl: string;
}

export async function createSubmissionFromPdf(
  input: CreateSubmissionInput,
): Promise<CreateSubmissionResult> {
  ensureConfigured();

  // A signature field placed on the document is what makes DocuSeal render the
  // "Sign here" widget on its hosted signing page. With a single submitter and no
  // party `role`, DocuSeal assigns the field to that submitter; the human role is
  // surfaced as the field `title`.
  const fields: NonNullable<CreateSubmissionFromPdfData['documents'][number]['fields']> | undefined =
    input.field
      ? [
          {
            name: 'signature',
            type: 'signature',
            required: input.field.required,
            ...(input.field.role ? { title: input.field.role } : {}),
            areas: [
              {
                x: input.field.area.x,
                y: input.field.area.y,
                w: input.field.area.w,
                h: input.field.area.h,
                page: input.field.area.page,
              },
            ],
          },
        ]
      : undefined;

  const requestData: CreateSubmissionFromPdfData = {
    name: input.name,
    send_email: false,
    documents: [{ name: input.name, file: input.pdfBase64, ...(fields ? { fields } : {}) }],
    submitters: [{ email: input.submitterEmail, name: input.submitterName }],
    completed_redirect_url: input.completedRedirectUrl,
  };

  const submission = await docuseal.createSubmissionFromPdf(requestData);

  const submissionId = submission?.id != null ? String(submission.id) : '';
  const signUrl = submission?.submitters?.[0]?.embed_src ?? '';
  if (!submissionId || !signUrl) {
    throw new Error('docuseal: response missing submission id or submitters[0].embed_src');
  }
  return { submissionId, signUrl };
}
