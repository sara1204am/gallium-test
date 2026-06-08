import { describe, it, expect, vi, beforeEach } from 'vitest';

const configure = vi.hoisted(() => vi.fn());
const createSubmissionFromPdfApi = vi.hoisted(() => vi.fn());

vi.mock('@docuseal/api', () => ({
  default: { configure, createSubmissionFromPdf: createSubmissionFromPdfApi },
}));
vi.mock('../../env', () => ({ env: { DOCUSEAL_API_KEY: 'k', DOCUSEAL_URL: 'https://docuseal.test' } }));

import { createSubmissionFromPdf } from './client';

beforeEach(() => {
  vi.clearAllMocks();
  createSubmissionFromPdfApi.mockResolvedValue({ id: 99, submitters: [{ embed_src: 'https://sign' }] });
});

const base = {
  name: 'R',
  pdfBase64: 'AAA',
  submitterEmail: 'u@test.com',
  submitterName: 'Ana',
  completedRedirectUrl: 'https://app/redir',
};

describe('createSubmissionFromPdf', () => {
  it('places a signature field with areas when a field is provided', async () => {
    await createSubmissionFromPdf({
      ...base,
      field: { area: { x: 0.1, y: 0.2, w: 0.3, h: 0.05, page: 2 }, role: 'Manager', required: true },
    });

    const arg = createSubmissionFromPdfApi.mock.calls[0]![0];
    expect(arg.documents[0].fields).toEqual([
      {
        name: 'signature',
        type: 'signature',
        required: true,
        title: 'Manager',
        areas: [{ x: 0.1, y: 0.2, w: 0.3, h: 0.05, page: 2 }],
      },
    ]);
  });

  it('sends a flat document (no fields) when no field is provided', async () => {
    await createSubmissionFromPdf(base);
    const arg = createSubmissionFromPdfApi.mock.calls[0]![0];
    expect(arg.documents[0].fields).toBeUndefined();
  });

  it('returns the submission id and signer embed url', async () => {
    const res = await createSubmissionFromPdf(base);
    expect(res).toEqual({ submissionId: '99', signUrl: 'https://sign' });
  });
});
