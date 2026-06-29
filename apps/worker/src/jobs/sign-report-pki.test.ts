// Tests for the in-process PKI report-signing helper.
//
// Prisma, the shared PKI cert resolver + signer, and the report-settings
// accessor are mocked. This module exports a plain async function, so we call it
// directly.
import { describe, expect, it, vi, beforeEach } from 'vitest';

const userFindUnique = vi.fn();
const sigCreate = vi.fn();
// The store passed to resolveSigningCert hits pkiCertificate, but since we mock
// resolveSigningCert itself those methods are never invoked — stub them anyway.
vi.mock('../prisma', () => ({
  prisma: {
    user: { findUnique: (...a: unknown[]) => userFindUnique(...a) },
    pkiCertificate: { findFirst: vi.fn(), create: vi.fn() },
    signatureAuditLog: { create: (...a: unknown[]) => sigCreate(...a) },
  },
}));

const resolveSigningCert = vi.fn();
vi.mock('@ga10/shared/reports/pki/cert', () => ({
  resolveSigningCert: (...a: unknown[]) => resolveSigningCert(...a),
}));

const signPdf = vi.fn();
vi.mock('@ga10/shared/reports/pki/signer', () => ({
  signPdf: (...a: unknown[]) => signPdf(...a),
}));

const getReportSettings = vi.fn();
vi.mock('../reports/settings', () => ({
  getReportSettings: () => getReportSettings(),
}));

async function call(
  input: { userId: string; generatedReportId: string; reason?: string } = {
    userId: 'user-1',
    generatedReportId: 'rep-1',
  },
) {
  const mod = await import('./sign-report-pki');
  return mod.signGeneratedReportPdf(Buffer.from('%PDF-original'), input);
}

describe('signGeneratedReportPdf', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getReportSettings.mockResolvedValue({
      defaultSignReason: 'Report certification',
      pkiOrgName: 'Gallium',
      pkiCountry: 'ES',
    });
    userFindUnique.mockResolvedValue({ firstName: 'Ann', lastName: 'Lee', username: 'al', email: 'a@b.c' });
    resolveSigningCert.mockResolvedValue({ serialNumber: 'SER-1' });
    signPdf.mockResolvedValue({
      signedPdf: Buffer.from('%PDF-signed'),
      hash: 'deadbeef',
      certificateSerial: 'SER-1',
    });
    sigCreate.mockResolvedValue({});
  });

  it('signs the PDF, resolving the signer name, and records the audit row', async () => {
    const { signedPdf, hash } = await call();

    expect(signedPdf.toString()).toBe('%PDF-signed');
    expect(hash).toBe('deadbeef');

    // Signer name derived from first + last name.
    expect(signPdf).toHaveBeenCalledWith(
      expect.any(Buffer),
      { serialNumber: 'SER-1' },
      expect.objectContaining({ userId: 'user-1', signerName: 'Ann Lee', country: 'ES' }),
    );
    expect(sigCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          userId: 'user-1',
          generatedReportId: 'rep-1',
          documentHash: 'deadbeef',
          certificateSerial: 'SER-1',
        }),
      }),
    );
  });

  it('uses an explicit reason override over the settings default', async () => {
    await call({ userId: 'user-1', generatedReportId: 'rep-1', reason: 'Custom reason' });
    expect(signPdf).toHaveBeenCalledWith(
      expect.any(Buffer),
      expect.anything(),
      expect.objectContaining({ reason: 'Custom reason' }),
    );
  });

  it('falls back to undefined signer name when the user is missing', async () => {
    userFindUnique.mockResolvedValue(null);
    await call();
    const opts = signPdf.mock.calls[0]![2] as { signerName?: string };
    expect(opts.signerName).toBeUndefined();
  });

  it('propagates a signing failure', async () => {
    signPdf.mockRejectedValue(new Error('sign boom'));
    await expect(call()).rejects.toThrow('sign boom');
    expect(sigCreate).not.toHaveBeenCalled();
  });
});
