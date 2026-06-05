import { describe, it, expect, vi, beforeEach } from 'vitest';

const createSubmissionFromPdf = vi.hoisted(() => vi.fn());
const prisma = vi.hoisted(() => ({
  user: { findUnique: vi.fn() },
  reportSignature: { create: vi.fn(), upsert: vi.fn() },
}));
const hubEmit = vi.hoisted(() => vi.fn());

vi.mock('./client', () => ({ createSubmissionFromPdf }));
vi.mock('../../prisma', () => ({ prisma }));
vi.mock('../../ws/hub', () => ({ hub: { emit: hubEmit } }));
vi.mock('../../logger', () => ({ logger: { info: vi.fn(), error: vi.fn(), warn: vi.fn() } }));
vi.mock('../../env', () => ({ env: { NEXT_PUBLIC_APP_URL: 'https://app.test' } }));

import { createSignatureForReport } from './submit';

beforeEach(() => {
  vi.clearAllMocks();
  prisma.user.findUnique.mockResolvedValue({ email: 'u@test.com', firstName: 'Ana', lastName: 'Paz' });
});

const base = { generatedReportId: 'gr1', templateId: 't1', userId: 'u1', pdfBuffer: Buffer.from('PDF'), reportName: 'R' };

describe('createSignatureForReport', () => {
  it('creates a pending signature and emits a pending WS event on success', async () => {
    createSubmissionFromPdf.mockResolvedValue({ submissionId: '123', signUrl: 'https://sign' });
    await createSignatureForReport(base);

    expect(createSubmissionFromPdf).toHaveBeenCalledWith(
      expect.objectContaining({
        submitterEmail: 'u@test.com',
        submitterName: 'Ana Paz',
        completedRedirectUrl: 'https://app.test/reports/signature-completed',
      }),
    );
    expect(prisma.reportSignature.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ submissionId: '123', status: 'pending' }) }),
    );
    expect(hubEmit).toHaveBeenCalledWith('user:u1', 'report:signature', { generatedReportId: 'gr1', status: 'pending', signUrl: 'https://sign' });
  });

  it('records failed + emits failed WS event when DocuSeal throws, never re-throwing', async () => {
    createSubmissionFromPdf.mockRejectedValue(new Error('docuseal down'));
    await expect(createSignatureForReport(base)).resolves.toBeUndefined();
    expect(prisma.reportSignature.upsert).toHaveBeenCalledWith(
      expect.objectContaining({ where: { generatedReportId: 'gr1' } }),
    );
    expect(hubEmit).toHaveBeenCalledWith('user:u1', 'report:signature', { generatedReportId: 'gr1', status: 'failed', error: 'docuseal down' });
  });
});
