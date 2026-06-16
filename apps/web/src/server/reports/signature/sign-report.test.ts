import { Readable } from 'node:stream';
import { describe, it, expect, vi, beforeEach } from 'vitest';

const store: Record<string, Buffer> = {};
vi.mock('@/server/storage/storage', () => ({
  // Real `storage.get` resolves a Readable; mirror that here and keep
  // `streamToBuffer` as the genuine implementation so sign-report's read path
  // is exercised honestly.
  storage: {
    get: vi.fn(async (k: string) => Readable.from([store[k]!])),
    put: vi.fn(async (k: string, b: Buffer) => { store[k] = b; return { key: k, etag: 'e' }; }),
    presign: vi.fn(async (k: string) => `https://minio/${k}`),
  },
  streamToBuffer: vi.fn(async (stream: Readable) => {
    const chunks: Buffer[] = [];
    for await (const chunk of stream) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk as Uint8Array));
    return Buffer.concat(chunks);
  }),
}));
// `signReport` reads the signer-name policy + default reason from the reports
// settings via `getReportSettings` (which queries `prisma.reportSettings`). Mock
// the accessor at the boundary so the unit test stays DB/Redis-free
// (testing.md). 'open' mode honours the client-supplied `signerName` and avoids a
// `prisma.user` lookup, keeping the prisma mock minimal.
vi.mock('../settings/get-settings', () => ({
  getReportSettings: vi.fn().mockResolvedValue({ signerNameMode: 'open', defaultSignReason: null }),
}));
vi.mock('./embed', () => ({ embedSignatureImage: vi.fn(async (b: Buffer) => Buffer.concat([b, Buffer.from('IMG')])) }));
vi.mock('../pki/signer', () => ({ signPdfReport: vi.fn(async (b: Buffer) => ({ signedPdf: Buffer.concat([b, Buffer.from('SIG')]), hash: 'a'.repeat(64) })) }));
const { upd } = vi.hoisted(() => ({ upd: vi.fn().mockResolvedValue({}) }));
vi.mock('@/server/prisma', () => ({ prisma: {
  generatedReport: { findFirst: vi.fn().mockResolvedValue({ id: 'r1', filePath: 'reports/r1.pdf', requestedBy: 'u1', templateId: 't1' }), update: vi.fn().mockResolvedValue({}) },
  reportSignature: { upsert: upd },
} }));

import { signReport } from './sign-report';

beforeEach(() => { store['reports/r1.pdf'] = Buffer.from('PDF'); });

describe('signReport', () => {
  it('embeds, signs, stores the signed PDF and records the signature', async () => {
    const res = await signReport({ generatedReportId: 'r1', userId: 'u1', imageDataUrl: 'data:image/png;base64,AA==', area: { x: 0, y: 0, w: 0.2, h: 0.05, page: 1 }, signerName: 'Ada' });
    expect(res.hash).toBe('a'.repeat(64));
    expect(store['reports/r1.pdf']!.toString()).toContain('SIG');
    expect(upd).toHaveBeenCalledOnce();
  });
  it('rejects when the caller is not the report owner', async () => {
    await expect(signReport({ generatedReportId: 'r1', userId: 'someone-else', imageDataUrl: 'data:image/png;base64,AA==', area: { x: 0, y: 0, w: 0.2, h: 0.05, page: 1 }, signerName: 'X' })).rejects.toThrow('forbidden');
  });
});
