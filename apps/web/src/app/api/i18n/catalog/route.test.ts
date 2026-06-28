import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mockLogger = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), child: vi.fn().mockReturnThis() };
const mockCtx = { requestId: 'test-request-id', ip: '127.0.0.1', prisma: {}, redis: {}, logger: mockLogger };

vi.mock('@/server/http/context', () => ({
  buildContext: vi.fn(() => mockCtx),
  extractIp: vi.fn(() => '127.0.0.1'),
}));

const getRuntimeMessages = vi.fn();
const getLatestPublishedVersion = vi.fn();
vi.mock('@/server/i18n/published-messages', () => ({
  getRuntimeMessages: (...a: unknown[]) => getRuntimeMessages(...a),
  getLatestPublishedVersion: (...a: unknown[]) => getLatestPublishedVersion(...a),
}));

function callGet(qs: string): Promise<Response> {
  return import('./route').then(({ GET }) =>
    GET(new NextRequest(`http://localhost/api/i18n/catalog${qs}`)),
  );
}

describe('GET /api/i18n/catalog', () => {
  beforeEach(() => {
    getRuntimeMessages.mockReset();
    getLatestPublishedVersion.mockReset();
  });

  it('returns version + messages for a valid locale (200)', async () => {
    getLatestPublishedVersion.mockResolvedValue(7);
    getRuntimeMessages.mockResolvedValue({ hello: 'hola' });
    const res = await callGet('?lang=es');
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ version: 7, messages: { hello: 'hola' } });
  });

  it('400 on an unsupported locale', async () => {
    const res = await callGet('?lang=zz');
    expect(res.status).toBe(400);
    expect(getRuntimeMessages).not.toHaveBeenCalled();
  });

  it('500 when a loader throws', async () => {
    getLatestPublishedVersion.mockRejectedValue(new Error('db down'));
    getRuntimeMessages.mockResolvedValue({});
    const res = await callGet('?lang=en');
    expect(res.status).toBe(500);
  });
});
