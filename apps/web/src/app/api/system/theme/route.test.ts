import { beforeEach, describe, expect, it, vi } from 'vitest';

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

vi.mock('@/lib/theme-utils', () => ({
  autoDarkColors: vi.fn((c: unknown) => ({ derivedFrom: c })),
}));

function callGet(): Promise<Response> {
  return import('./route').then(({ GET }) =>
    GET(new Request('http://localhost/api/system/theme')),
  );
}

describe('GET /api/system/theme', () => {
  beforeEach(() => getAllSystemSettings.mockReset());

  it('returns theme defaults + derived dark colors (200)', async () => {
    getAllSystemSettings.mockResolvedValue({
      themes: { defaultId: 'ocean', mode: 'auto', customColors: { primary: '#0af' } },
    });
    const res = await callGet();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      defaultId: 'ocean',
      mode: 'auto',
      customLight: { primary: '#0af' },
      customDark: { derivedFrom: { primary: '#0af' } },
    });
    expect(res.headers.get('cache-control')).toContain('s-maxage=300');
  });
});
