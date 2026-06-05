import { describe, it, expect, vi, beforeEach } from 'vitest';

const prisma = vi.hoisted(() => ({
  reportSignature: { findUnique: vi.fn(), update: vi.fn() },
}));
const storagePut = vi.hoisted(() => vi.fn());
const storagePresign = vi.hoisted(() => vi.fn());
const redisPublish = vi.hoisted(() => vi.fn());

vi.mock('@/server/prisma', () => ({ prisma }));
vi.mock('@/server/storage/storage', () => ({ storage: { put: storagePut, presign: storagePresign } }));
vi.mock('@/server/redis', () => ({ redis: { publish: redisPublish } }));

import { handleWebhook, getSignatureStatus } from './service';

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal('fetch', vi.fn(async () => ({
    ok: true,
    headers: { get: () => 'application/pdf' },
    arrayBuffer: async () => new Uint8Array([1, 2, 3]).buffer,
  })));
});

const row = {
  id: 's1', generatedReportId: 'gr1', createdBy: 'u1', submissionId: '123', status: 'pending',
  signUrl: 'https://sign', signedFilePath: null, auditLogPath: null,
};

describe('handleWebhook', () => {
  it('downloads, stores, marks signed, and publishes to redis', async () => {
    prisma.reportSignature.findUnique.mockResolvedValue(row);
    await handleWebhook({
      event_type: 'submission.completed',
      data: { id: '123', documents: [{ url: 'https://d/signed.pdf' }], audit_log_url: 'https://d/audit.pdf' },
    });
    expect(storagePut).toHaveBeenCalledWith('reports/gr1.signed.pdf', expect.anything(), 'application/pdf');
    expect(storagePut).toHaveBeenCalledWith('reports/gr1.audit.pdf', expect.anything(), 'application/pdf');
    expect(prisma.reportSignature.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ status: 'signed' }) }),
    );
    expect(redisPublish).toHaveBeenCalledWith('report:signature:u1', expect.stringContaining('"status":"signed"'));
  });

  it('is idempotent: a webhook for an already-signed row is a no-op', async () => {
    prisma.reportSignature.findUnique.mockResolvedValue({ ...row, status: 'signed' });
    await handleWebhook({ event_type: 'submission.completed', data: { id: '123', documents: [{ url: 'https://d/s.pdf' }] } });
    expect(storagePut).not.toHaveBeenCalled();
    expect(prisma.reportSignature.update).not.toHaveBeenCalled();
  });

  it('marks declined without downloading', async () => {
    prisma.reportSignature.findUnique.mockResolvedValue(row);
    await handleWebhook({ event_type: 'submission.declined', data: { id: '123' } });
    expect(storagePut).not.toHaveBeenCalled();
    expect(prisma.reportSignature.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ status: 'declined' }) }),
    );
    expect(redisPublish).toHaveBeenCalledWith('report:signature:u1', expect.stringContaining('"status":"declined"'));
  });

  it('ignores an unknown submissionId', async () => {
    prisma.reportSignature.findUnique.mockResolvedValue(null);
    await handleWebhook({ event_type: 'submission.completed', data: { id: 'nope', documents: [{ url: 'https://d/s.pdf' }] } });
    expect(prisma.reportSignature.update).not.toHaveBeenCalled();
  });
});

describe('getSignatureStatus', () => {
  it('returns null when no signature exists', async () => {
    prisma.reportSignature.findUnique.mockResolvedValue(null);
    expect(await getSignatureStatus('grX')).toBeNull();
  });

  it('returns presigned download URLs when signed', async () => {
    prisma.reportSignature.findUnique.mockResolvedValue({
      ...row, status: 'signed', signedFilePath: 'reports/gr1.signed.pdf', auditLogPath: 'reports/gr1.audit.pdf',
    });
    storagePresign.mockResolvedValueOnce('https://dl/signed').mockResolvedValueOnce('https://dl/audit');
    const res = await getSignatureStatus('gr1');
    expect(res).toEqual({
      status: 'signed', signUrl: 'https://sign',
      signedDownloadUrl: 'https://dl/signed', auditDownloadUrl: 'https://dl/audit',
    });
  });
});
