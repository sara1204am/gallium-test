import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mockLogger = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), child: vi.fn().mockReturnThis() };
const mockCtx = { requestId: 'test-request-id', ip: '127.0.0.1', prisma: {}, redis: {}, logger: mockLogger };

vi.mock('@/server/http/context', () => ({
  buildContext: vi.fn(() => mockCtx),
  extractIp: vi.fn(() => '127.0.0.1'),
}));

const getAllSystemSettings = vi.fn();
vi.mock('@/server/services/system-settings.service', () => ({
  getAllSystemSettings: (...a: unknown[]) => getAllSystemSettings(...a),
}));

function callGet(): Promise<Response> {
  return import('./route').then(({ GET }) =>
    GET(new NextRequest('http://localhost/api/theme')),
  );
}

describe('GET /api/theme', () => {
  beforeEach(() => getAllSystemSettings.mockReset());

  it('returns the themes block with a cache header (200)', async () => {
    getAllSystemSettings.mockResolvedValue({ themes: { defaultId: 'ocean' } });
    const res = await callGet();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ defaultId: 'ocean' });
    expect(res.headers.get('cache-control')).toContain('s-maxage=60');
  });
});
