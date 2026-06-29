import { beforeEach, describe, expect, it, vi } from 'vitest';

const pingDb = vi.fn();
const pingRedis = vi.fn();
vi.mock('@/server/services/health.service', () => ({
  pingDb: (...a: unknown[]) => pingDb(...a),
  pingRedis: (...a: unknown[]) => pingRedis(...a),
}));

vi.mock('@/lib/version.generated', () => ({ APP_VERSION: '9.9.9' }));

describe('/api/health', () => {
  beforeEach(() => {
    pingDb.mockReset();
    pingRedis.mockReset();
  });

  it('GET 200 ok when both deps are up', async () => {
    pingDb.mockResolvedValue('up');
    pingRedis.mockResolvedValue('up');
    const { GET } = await import('./route');
    const res = await GET();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: 'ok', db: 'up', redis: 'up', version: '9.9.9' });
  });

  it('GET 503 degraded when a dep is down', async () => {
    pingDb.mockResolvedValue('down');
    pingRedis.mockResolvedValue('up');
    const { GET } = await import('./route');
    const res = await GET();
    expect(res.status).toBe(503);
    expect((await res.json()).status).toBe('degraded');
  });

  it('HEAD 200 when up, 503 when down', async () => {
    pingDb.mockResolvedValue('up');
    pingRedis.mockResolvedValue('up');
    const { HEAD } = await import('./route');
    expect((await HEAD()).status).toBe(200);
    pingRedis.mockResolvedValue('down');
    expect((await HEAD()).status).toBe(503);
  });
});
