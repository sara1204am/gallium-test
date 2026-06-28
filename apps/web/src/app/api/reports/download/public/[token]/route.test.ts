import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

// Public, token-based download — NOT withAuth. Rate-limited per IP.
vi.mock('@/server/redis', () => ({ redis: {} }));
const consumeRateLimit = vi.fn();
vi.mock('@/server/http/rate-limit', () => ({ consumeRateLimit: (...a: unknown[]) => consumeRateLimit(...a) }));
const getPublicReportDownload = vi.fn();
vi.mock('@/server/services/report-generated.service', () => ({
  getPublicReportDownload: (...a: unknown[]) => getPublicReportDownload(...a),
}));

const TOKEN = 'abc123';
const params = Promise.resolve({ token: TOKEN });
async function callGet(): Promise<Response> {
  const { GET } = await import('./route');
  return GET(new NextRequest(`http://localhost/api/reports/download/public/${TOKEN}`), { params });
}

describe('GET /api/reports/download/public/[token]', () => {
  beforeEach(() => {
    consumeRateLimit.mockReset().mockResolvedValue(undefined);
    getPublicReportDownload.mockReset();
  });

  it('streams the file as an attachment (200)', async () => {
    getPublicReportDownload.mockResolvedValue({
      body: Buffer.from('PDFDATA'),
      contentType: 'application/pdf',
      filename: 'report.pdf',
    });
    const res = await callGet();
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('application/pdf');
    expect(res.headers.get('content-disposition')).toContain('report.pdf');
  });

  it('404 when the token resolves to nothing', async () => {
    getPublicReportDownload.mockResolvedValue(null);
    expect((await callGet()).status).toBe(404);
  });

  it('429 when rate-limited', async () => {
    consumeRateLimit.mockRejectedValue(new Error('limited'));
    const res = await callGet();
    expect(res.status).toBe(429);
    expect(getPublicReportDownload).not.toHaveBeenCalled();
  });
});
