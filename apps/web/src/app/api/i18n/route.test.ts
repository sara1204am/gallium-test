import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import type { RequestContext } from '@/server/http/context';

// ── harness mocks (mirrors app/api/**/route.test.ts) ──────────────────────────
// This route is PUBLIC (no withAuth) — it builds context directly and reads
// prisma + redis. Mock those boundaries.
const mockLogger = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), child: vi.fn().mockReturnThis() };
const mockCtx = {
  requestId: 'test-request-id', ip: '127.0.0.1', prisma: {}, redis: {}, logger: mockLogger,
} as unknown as RequestContext;

vi.mock('@/server/http/context', () => ({
  buildContext: vi.fn(() => mockCtx),
  extractIp: vi.fn(() => '127.0.0.1'),
}));

const redisGet = vi.fn();
const redisSet = vi.fn();
const redisDel = vi.fn();
vi.mock('@/server/redis', () => ({
  redis: { get: (...a: unknown[]) => redisGet(...a), set: (...a: unknown[]) => redisSet(...a), del: (...a: unknown[]) => redisDel(...a) },
}));

const settingsFindUnique = vi.fn();
const versionFindFirst = vi.fn();
vi.mock('@/server/prisma', () => ({
  prisma: {
    translation_module_settings: { findUnique: (...a: unknown[]) => settingsFindUnique(...a) },
    translation_version: { findFirst: (...a: unknown[]) => versionFindFirst(...a) },
  },
}));

async function callGet(qs: string): Promise<Response> {
  const { GET } = await import('./route');
  return GET(new NextRequest(`http://localhost/api/i18n${qs}`));
}

describe('GET /api/i18n', () => {
  beforeEach(() => {
    redisGet.mockReset().mockResolvedValue(null);
    redisSet.mockReset().mockResolvedValue('OK');
    redisDel.mockReset().mockResolvedValue(1);
    settingsFindUnique.mockReset();
    versionFindFirst.mockReset();
  });

  it('returns 400 when module is missing', async () => {
    const res = await callGet('?lang=en');
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: { code: 'missing_module' } });
  });

  it('serves a cached slice without touching prisma', async () => {
    redisGet.mockResolvedValue(JSON.stringify({ title: 'Hello' }));
    const res = await callGet('?module=beneficiaries&lang=en');
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ title: 'Hello' });
    expect(settingsFindUnique).not.toHaveBeenCalled();
  });

  it('returns {} when bootstrap not completed', async () => {
    settingsFindUnique.mockResolvedValue({ bootstrapCompleted: false });
    const res = await callGet('?module=beneficiaries&lang=en');
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({});
  });

  it('computes a module slice from the latest published snapshot and caches it', async () => {
    settingsFindUnique.mockResolvedValue({ bootstrapCompleted: true });
    versionFindFirst.mockResolvedValue({
      snapshotData: { en: { 'beneficiaries.title': 'Beneficiaries', 'other.x': 'no' } },
    });
    const res = await callGet('?module=beneficiaries&lang=en');
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ title: 'Beneficiaries' });
    expect(redisSet).toHaveBeenCalled();
  });

  it('returns {} when there is no published version', async () => {
    settingsFindUnique.mockResolvedValue({ bootstrapCompleted: true });
    versionFindFirst.mockResolvedValue(null);
    const res = await callGet('?module=beneficiaries&lang=en');
    expect(await res.json()).toEqual({});
  });

  it('maps an unexpected prisma error to 500', async () => {
    settingsFindUnique.mockRejectedValue(new Error('db down'));
    const res = await callGet('?module=beneficiaries&lang=en');
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: { code: 'internal' } });
  });
});
