import { describe, it, expect, vi, afterEach } from 'vitest';
import { PDFDocument } from 'pdf-lib';

afterEach(() => { vi.unstubAllEnvs(); });

vi.mock('@/server/prisma', () => ({ prisma: { signatureAuditLog: { create: vi.fn().mockResolvedValue({}) }, pkiCertificate: { findFirst: vi.fn().mockResolvedValue(null), create: vi.fn().mockResolvedValue({}) } } }));

// `signPdfReport` (and `resolveSigningCert`) read the org name / country / default
// reason from the reports settings via `getReportSettings`, which queries
// `prisma.reportSettings`. Mock the accessor at the boundary so the test signs
// against a self-signed cert without a settings table / DB (testing.md).
vi.mock('../settings/get-settings', () => ({
  getReportSettings: vi.fn().mockResolvedValue({
    pkiOrgName: 'Test Org',
    pkiCountry: 'BO',
    defaultSignReason: null,
  }),
}));

import { signPdfReport } from './signer';

describe('signPdfReport (org cert)', () => {
  it('returns a signed PDF with a PKCS#7 ByteRange and a sha256 hash', async () => {
    vi.stubEnv('PKI_PASSPHRASE', 'test-pass');
    const doc = await PDFDocument.create();
    doc.addPage([595, 842]);
    const pdf = Buffer.from(await doc.save({ useObjectStreams: false }));
    const { signedPdf, hash } = await signPdfReport(pdf, { userId: 'u1', generatedReportId: 'r1', reason: 'Test' });
    expect(signedPdf.includes(Buffer.from('/ByteRange'))).toBe(true);
    expect(signedPdf.includes(Buffer.from('adbe.pkcs7.detached'))).toBe(true);
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
  });
});
