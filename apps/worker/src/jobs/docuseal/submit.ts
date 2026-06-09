import type { SignatureArea } from '@ga10/shared';
import { prisma } from '../../prisma';
import { logger } from '../../logger';
import { hub } from '../../ws/hub';
import { env } from '../../env';
import { createSubmissionFromPdf } from './client';

export interface SignatureFieldInput {
  area: SignatureArea;
  role: string;
  required: boolean;
}

export interface CreateSignatureInput {
  generatedReportId: string;
  templateId: string;
  userId: string;
  pdfBuffer: Buffer;
  reportName: string;
  /** Placed signature field → DocuSeal area. When absent, the submission is
   *  created without a signature widget (legacy flag-only templates). */
  signatureField?: SignatureFieldInput;
}

// Creates a DocuSeal submission for a freshly rendered report PDF. Fully
// self-contained: any failure marks the signature `failed` and emits a failed
// WS event, but NEVER throws — the report PDF is already persisted and must
// stay `done`.
export async function createSignatureForReport(input: CreateSignatureInput): Promise<void> {
  const channel = `user:${input.userId}`;
  try {
    const signer = await prisma.user.findUnique({
      where: { id: input.userId },
      select: { email: true, firstName: true, lastName: true },
    });
    const submitterEmail = signer?.email ?? '';
    const submitterName =
      [signer?.firstName, signer?.lastName].filter(Boolean).join(' ') || submitterEmail || input.userId;
    if (!submitterEmail) throw new Error(`No email on file for user ${input.userId}`);

    const baseUrl = (env.NEXT_PUBLIC_APP_URL ?? 'http://localhost:3650').replace(/\/$/, '');
    const completedRedirectUrl = `${baseUrl}/reports/signature-completed`;

    const { submissionId, signUrl } = await createSubmissionFromPdf({
      name: input.reportName,
      pdfBase64: input.pdfBuffer.toString('base64'),
      submitterEmail,
      submitterName,
      completedRedirectUrl,
      field: input.signatureField,
    });

    await prisma.reportSignature.create({
      data: {
        generatedReportId: input.generatedReportId,
        templateId: input.templateId,
        submissionId,
        submitterEmail,
        submitterName,
        signUrl,
        status: 'pending',
        createdBy: input.userId,
      },
    });

    hub.emit(channel, 'report:signature', {
      generatedReportId: input.generatedReportId,
      status: 'pending',
      signUrl,
    });
    logger.info({ generatedReportId: input.generatedReportId, submissionId }, 'docuseal: submission created');
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    logger.error({ err, generatedReportId: input.generatedReportId }, 'docuseal: submission failed');
    try {
      await prisma.reportSignature.upsert({
        where: { generatedReportId: input.generatedReportId },
        create: {
          generatedReportId: input.generatedReportId,
          templateId: input.templateId,
          submissionId: `failed-${input.generatedReportId}`,
          submitterEmail: '',
          submitterName: '',
          signUrl: '',
          status: 'failed',
          errorMessage: message,
          createdBy: input.userId,
        },
        update: { status: 'failed', errorMessage: message },
      });
    } catch {
      // best-effort: do not shadow the original error
    }
    hub.emit(channel, 'report:signature', {
      generatedReportId: input.generatedReportId,
      status: 'failed',
      error: message,
    });
  }
}
