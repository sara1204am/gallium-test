import { beforeEach, describe, expect, it, vi } from 'vitest';

// Mock the Prisma client used by the verifier. Each model method is a vi.fn so
// tests can control the rows returned per-scenario without a real DB.
// vi.hoisted lets these mocks be referenced inside the hoisted vi.mock factories.
const { prismaMock, isCertificateRevokedMock } = vi.hoisted(() => ({
  prismaMock: {
    generatedReport: { findUnique: vi.fn() },
    signatureAuditLog: { findFirst: vi.fn() },
    userCertificate: { findFirst: vi.fn() },
  },
  isCertificateRevokedMock: vi.fn(),
}));
vi.mock('@/server/prisma', () => ({ prisma: prismaMock }));

// Revocation check is exercised in its own module; here we stub it so the
// verifier path under test (signedAt gating) is isolated.
vi.mock('./revocation', () => ({
  isCertificateRevoked: (serial: string) => isCertificateRevokedMock(serial),
}));

// node-forge only needs to yield a CN for the success path's signerInfo.
vi.mock('node-forge', () => ({
  default: {
    pki: {
      certificateFromPem: () => ({
        subject: { getField: () => ({ value: 'Test Signer' }) },
      }),
    },
  },
}));

import { verifyDocumentByHash } from './verifier';

const HASH = 'a'.repeat(64);

describe('verifyDocumentByHash', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    isCertificateRevokedMock.mockResolvedValue(false);
  });

  it('returns valid:true for a signed report with a matching audit log', async () => {
    prismaMock.generatedReport.findUnique.mockResolvedValue({
      id: 'report-1',
      hash: HASH,
      signedAt: new Date('2026-06-01T00:00:00Z'),
      signerUserId: 'user-1',
      status: 'done',
      template: { verifyMode: 'confirm' },
    });
    prismaMock.signatureAuditLog.findFirst.mockResolvedValue({
      id: 'audit-1',
      generatedReportId: 'report-1',
      certificateSerial: 'SERIAL-1',
      signedAt: new Date('2026-06-01T00:00:00Z'),
    });
    prismaMock.userCertificate.findFirst.mockResolvedValue({
      serialNumber: 'SERIAL-1',
      certificate: '-----BEGIN CERTIFICATE-----\nMIIB\n-----END CERTIFICATE-----',
      validFrom: new Date('2026-01-01T00:00:00Z'),
      validTo: new Date('2027-01-01T00:00:00Z'),
    });

    const result = await verifyDocumentByHash(HASH);

    expect(result.valid).toBe(true);
    expect(result.signerInfo).toMatchObject({
      commonName: 'Test Signer',
      serialNumber: 'SERIAL-1',
    });
    // §8.5 / C-6: the template's verifyMode is surfaced on the result.
    expect(result.verifyMode).toBe('confirm');
  });

  it('returns valid:false when the report is not digitally signed (signedAt null)', async () => {
    prismaMock.generatedReport.findUnique.mockResolvedValue({
      id: 'report-2',
      hash: HASH,
      signedAt: null,
      signerUserId: null,
      status: 'done',
    });

    const result = await verifyDocumentByHash(HASH);

    expect(result.valid).toBe(false);
    expect(result.reason).toBe('Document is not digitally signed');
    // Must short-circuit before looking up the audit log.
    expect(prismaMock.signatureAuditLog.findFirst).not.toHaveBeenCalled();
  });

  it('returns valid:false when the hash is unknown', async () => {
    prismaMock.generatedReport.findUnique.mockResolvedValue(null);

    const result = await verifyDocumentByHash(HASH);

    expect(result.valid).toBe(false);
    expect(result.reason).toBe('Document hash not found');
  });
});
