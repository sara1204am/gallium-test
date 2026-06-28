/**
 * Coverage-gap tests for system-settings.service.ts. The existing test covers
 * getAllSystemSettings/putThemes/putLanguage/putBranding/putPortal + atomicity.
 * This file fills putLogin, putRuntimeSection, setFaviconSizes and the
 * section-getter convenience reads.
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { ROLES } from '@ga10/shared';

vi.mock('../redis', () => {
  const map = new Map<string, string>();
  return {
    redis: {
      get: vi.fn(async (k: string) => map.get(k) ?? null),
      set: vi.fn(async (k: string, v: string) => { map.set(k, v); return 'OK'; }),
      del: vi.fn(async (k: string) => { map.delete(k); return 1; }),
      publish: vi.fn(async () => 1),
      duplicate: vi.fn(),
    },
  };
});

vi.mock('../auth/acl', () => ({
  enforce: vi.fn(async (roles: string[]) => roles.includes(ROLES.SUPER_ADMIN)),
}));

vi.mock('../storage', () => ({
  storage: {
    presign: vi.fn(async (key: string) => `https://signed.test/${key}`),
    put: vi.fn(),
    delete: vi.fn(),
    get: vi.fn(),
    exists: vi.fn(),
  },
}));

const findManyMock = vi.fn();
const upsertMock = vi.fn();
const auditCreateMock = vi.fn();
const txMock = vi.fn((fn: (tx: unknown) => Promise<unknown>) => fn(prisma));
const prisma = {
  system_setting: { findMany: findManyMock, findUnique: vi.fn(), upsert: upsertMock },
  entity_audit_log: { create: auditCreateMock },
  $transaction: txMock,
} as unknown as import('../http/context').RequestContext['prisma'];

const ctx = { prisma } as unknown as import('../http/context').RequestContext;

import {
  putLogin,
  putRuntimeSection,
  setFaviconSizes,
  getSystemBranding,
  getSystemPortalConfig,
  getSystemDefaultLocale,
} from './system-settings.service';
import { redis } from '../redis';

beforeEach(() => {
  findManyMock.mockReset();
  upsertMock.mockReset().mockResolvedValue(undefined);
  auditCreateMock.mockReset().mockResolvedValue(undefined);
  txMock.mockClear();
  vi.mocked(redis.del).mockClear();
  vi.mocked(redis.publish).mockClear();
  vi.mocked(redis.get).mockReset().mockResolvedValue(null);
});

describe('putLogin', () => {
  const input = {
    layout: 'split-right' as const,
    solidColor: '#2563eb',
    overlayText: 'Welcome',
    imageKeys: ['k1'],
    showPasskey: true,
    showForgot: false,
    showRemember: true,
    showBeneficiary: false,
  };

  it('throws when not superadmin', async () => {
    findManyMock.mockResolvedValue([]);
    await expect(putLogin(ctx, ['admin'], 'u1', input)).rejects.toThrow();
  });

  it('upserts all 8 login keys and invalidates the cache', async () => {
    findManyMock.mockResolvedValue([]);
    await putLogin(ctx, [ROLES.SUPER_ADMIN], 'u1', input);
    expect(upsertMock).toHaveBeenCalledTimes(8);
    expect(redis.del).toHaveBeenCalledWith('system:settings:v1');
    const overlayCall = upsertMock.mock.calls.find((c) => c[0].where.key === 'login_overlay_text');
    expect(overlayCall![0]).toMatchObject({ update: { value: 'Welcome', updatedBy: 'u1' } });
  });
});

describe('putRuntimeSection', () => {
  it('upserts each flat key under the section and audits it', async () => {
    findManyMock.mockResolvedValue([]);
    const result = await putRuntimeSection(ctx, [ROLES.SUPER_ADMIN], 'u1', 'uploads', {
      max_upload_mb: 25,
      allow_executables: false,
    });
    expect(result).toEqual({ max_upload_mb: 25, allow_executables: false });
    expect(upsertMock).toHaveBeenCalledTimes(2);
    expect(auditCreateMock).toHaveBeenCalledTimes(1);
    expect(auditCreateMock.mock.calls[0]![0].data.diffJson).toMatchObject({ section: 'uploads' });
    expect(redis.del).toHaveBeenCalledWith('system:settings:v1');
  });

  it('throws when not superadmin', async () => {
    await expect(
      putRuntimeSection(ctx, ['admin'], 'u1', 'uploads', { max_upload_mb: 25 }),
    ).rejects.toThrow();
  });
});

describe('setFaviconSizes', () => {
  it('upserts the favicon-sizes blob and invalidates the cache (no transaction)', async () => {
    await setFaviconSizes(ctx, 'u1', { '512': 'a', '192': 'b', '180': 'c', '32': 'd', '16': 'e' });
    expect(upsertMock).toHaveBeenCalledWith(
      expect.objectContaining({ where: { key: 'branding_favicon_sizes' } }),
    );
    expect(redis.del).toHaveBeenCalledWith('system:settings:v1');
  });
});

describe('section getters', () => {
  it('getSystemBranding returns the branding slice', async () => {
    findManyMock.mockResolvedValue([{ key: 'platform_name', value: 'Acme' }]);
    expect((await getSystemBranding(ctx)).platformName).toBe('Acme');
  });

  it('getSystemPortalConfig returns portal defaults when unset', async () => {
    findManyMock.mockResolvedValue([]);
    const portal = await getSystemPortalConfig(ctx);
    expect(portal.layout).toBe('split-card');
    expect(portal.showSignup).toBe(false);
  });

  it('getSystemDefaultLocale falls back to es', async () => {
    findManyMock.mockResolvedValue([]);
    expect(await getSystemDefaultLocale(ctx)).toBe('es');
  });
});
