import docuseal from '@docuseal/api';
import type { CreateSubmissionFromPdfData } from '@docuseal/api';
import { env } from '../../env';

let configured = false;
function ensureConfigured(): void {
  if (configured) return;
  docuseal.configure({ key: env.DOCUSEAL_API_KEY ?? '', url: env.DOCUSEAL_URL });
  configured = true;
}

export interface CreateSubmissionInput {
  name: string;
  pdfBase64: string;
  submitterEmail: string;
  submitterName: string;
  completedRedirectUrl: string;
}

export interface CreateSubmissionResult {
  submissionId: string;
  signUrl: string;
}

export async function createSubmissionFromPdf(
  input: CreateSubmissionInput,
): Promise<CreateSubmissionResult> {
  ensureConfigured();

  const requestData: CreateSubmissionFromPdfData = {
    name: input.name,
    send_email: false,
    documents: [{ name: input.name, file: input.pdfBase64 }],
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
