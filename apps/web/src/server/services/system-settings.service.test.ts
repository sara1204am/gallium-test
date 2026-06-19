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
// Mirror Prisma's interactive transaction: run the callback with the same mock
// client as the `tx` so the upserts + audit write are observable on these mocks.
const txMock = vi.fn((fn: (tx: unknown) => Promise<unknown>) => fn(prisma));
const prisma = {
  system_setting: { findMany: findManyMock, findUnique: vi.fn(), upsert: upsertMock },
  entity_audit_log: { create: auditCreateMock },
  $transaction: txMock,
} as unknown as import('../http/context').RequestContext['prisma'];

const ctx = { prisma } as unknown as import('../http/context').RequestContext;

import {
  getAllSystemSettings,
  putThemes,
  putLanguage,
  putBranding,
  putPortal,
} from './system-settings.service';
import { redis } from '../redis';

beforeEach(() => {
  findManyMock.mockReset();
  upsertMock.mockReset();
  auditCreateMock.mockReset();
  txMock.mockClear();
  vi.mocked(redis.del).mockClear();
  vi.mocked(redis.publish).mockClear();
  vi.mocked(redis.get).mockReset();
  vi.mocked(redis.get).mockResolvedValue(null);
});

describe('getAllSystemSettings', () => {
  it('returns defaults when no rows exist', async () => {
    findManyMock.mockResolvedValue([]);
    const result = await getAllSystemSettings(ctx);
    expect(result.themes.defaultId).toBe('default');
    expect(result.themes.mode).toBe('light');
    expect(result.language.locale).toBe('es');
    expect(result.login.layout).toBe('split-right');
    expect(result.branding.platformName).toBe('Gallium');
  });

  it('resolves storage keys to URLs', async () => {
    findManyMock.mockResolvedValue([
      { key: 'branding_logo_h', value: 'system/logo-h/abc-logo.png' },
    ]);
    const result = await getAllSystemSettings(ctx);
    expect(result.branding.logoH).toBe('https://signed.test/system/logo-h/abc-logo.png');
  });
});

describe('putThemes', () => {
  it('throws when not superadmin', async () => {
    findManyMock.mockResolvedValue([]);
    await expect(
      putThemes(ctx, ['admin'], 'u1', { defaultId: 'ocean', mode: 'dark' }),
    ).rejects.toThrow();
  });

  it('upserts theme keys and invalidates cache', async () => {
    // After upsert + cache invalidation, getAllSystemSettings re-reads DB and returns ocean
    findManyMock.mockResolvedValue([
      { key: 'theme_default', value: 'ocean' },
      { key: 'theme_mode', value: 'dark' },
    ]);
    upsertMock.mockResolvedValue(undefined);
    await putThemes(ctx, [ROLES.SUPER_ADMIN], 'u1', { defaultId: 'ocean', mode: 'dark' });
    expect(upsertMock).toHaveBeenCalledTimes(2);
    expect(redis.del).toHaveBeenCalledWith('system:settings:v1');
    expect(redis.publish).toHaveBeenCalledWith('system_settings:updated', '{}');
    expect(redis.publish).toHaveBeenCalledWith(
      'theme:updated:global',
      expect.stringContaining('"defaultId":"ocean"'),
    );
  });
});

describe('putLanguage', () => {
  it('upserts locale and invalidates the shared settings cache', async () => {
    findManyMock.mockResolvedValue([]);
    upsertMock.mockResolvedValue(undefined);
    await putLanguage(ctx, [ROLES.SUPER_ADMIN], 'u1', { locale: 'fr' });
    expect(upsertMock).toHaveBeenCalledWith({
      where: { key: 'default_locale' },
      create: { key: 'default_locale', value: 'fr', updatedBy: 'u1' },
      update: { value: 'fr', updatedBy: 'u1' },
    });
    // request.ts now reads the locale from `system:settings:v1`; clearing that
    // key (not a dead `i18n:default_locale`) is what propagates the change.
    expect(redis.del).toHaveBeenCalledWith('system:settings:v1');
  });
});

describe('putBranding', () => {
  it('clears favicon_sizes when faviconKey is null', async () => {
    findManyMock.mockResolvedValue([]);
    upsertMock.mockResolvedValue(undefined);
    await putBranding(ctx, [ROLES.SUPER_ADMIN], 'u1', {
      logoHKey: null, logoVKey: null, faviconKey: null, presetId: null, platformName: 'Gallium',
    });
    const sizeCall = upsertMock.mock.calls.find(
      (c) => c[0].where.key === 'branding_favicon_sizes',
    );
    expect(sizeCall).toBeDefined();
  });

  it('upserts platform_name', async () => {
    findManyMock.mockResolvedValue([]);
    upsertMock.mockResolvedValue(undefined);
    await putBranding(ctx, [ROLES.SUPER_ADMIN], 'u1', {
      logoHKey: null, logoVKey: null, faviconKey: null, presetId: null, platformName: 'Custom Name',
    });
    const platformCall = upsertMock.mock.calls.find(
      (c) => c[0].where.key === 'platform_name',
    );
    expect(platformCall).toBeDefined();
    expect(platformCall![0]).toMatchObject({
      where: { key: 'platform_name' },
      create: { key: 'platform_name', value: 'Custom Name', updatedBy: 'u1' },
      update: { value: 'Custom Name', updatedBy: 'u1' },
    });
  });
});

describe('putPortal', () => {
  it('upserts all 6 portal keys and invalidates cache', async () => {
    findManyMock.mockResolvedValue([]);
    upsertMock.mockResolvedValue(undefined);
    await putPortal(ctx, [ROLES.SUPER_ADMIN], 'u1', {
      layout: 'split-card',
      gradientFrom: '#ff0000',
      gradientTo: '#0000ff',
      imageKeys: ['key1', 'key2'],
      overlayText: 'Hello portal',
      showSignup: true,
    });
    expect(upsertMock).toHaveBeenCalledTimes(6);
    expect(redis.del).toHaveBeenCalledWith('system:settings:v1');
    expect(redis.publish).toHaveBeenCalledWith('system_settings:updated', '{}');
  });

  it('throws when not superadmin', async () => {
    findManyMock.mockResolvedValue([]);
    await expect(
      putPortal(ctx, ['admin'], 'u1', {
        layout: 'centered-card',
        gradientFrom: '#ff0000',
        gradientTo: '#0000ff',
        imageKeys: [],
        overlayText: '',
        showSignup: false,
      }),
    ).rejects.toThrow();
  });

  it('upserts with showSignup false', async () => {
    findManyMock.mockResolvedValue([]);
    upsertMock.mockResolvedValue(undefined);
    await putPortal(ctx, [ROLES.SUPER_ADMIN], 'u1', {
      layout: 'centered-card',
      gradientFrom: '#2563eb',
      gradientTo: '#172554',
      imageKeys: [],
      overlayText: '',
      showSignup: false,
    });
    const signupCall = upsertMock.mock.calls.find(
      (c) => c[0].where.key === 'portal_show_signup',
    );
    expect(signupCall).toBeDefined();
    expect(signupCall![0]).toMatchObject({
      where: { key: 'portal_show_signup' },
      update: { value: false, updatedBy: 'u1' },
    });
  });
});

describe('atomicity + audit (D2/D7)', () => {
  it('wraps the writes in a $transaction and audits the section change', async () => {
    findManyMock.mockResolvedValue([]);
    upsertMock.mockResolvedValue(undefined);
    auditCreateMock.mockResolvedValue(undefined);
    await putThemes(ctx, [ROLES.SUPER_ADMIN], 'u1', { defaultId: 'ocean', mode: 'dark' });
    expect(txMock).toHaveBeenCalledTimes(1);
    expect(auditCreateMock).toHaveBeenCalledTimes(1);
    expect(auditCreateMock.mock.calls[0]![0]).toMatchObject({
      data: {
        model: 'system_setting',
        entityId: 'themes',
        operation: 'update',
        userId: 'u1',
      },
    });
  });

  it('records before→after in the audit diff', async () => {
    findManyMock.mockResolvedValue([{ key: 'default_locale', value: 'es' }]);
    upsertMock.mockResolvedValue(undefined);
    auditCreateMock.mockResolvedValue(undefined);
    await putLanguage(ctx, [ROLES.SUPER_ADMIN], 'u1', { locale: 'fr' });
    expect(auditCreateMock.mock.calls[0]![0].data.diffJson).toMatchObject({
      section: 'language',
      before: { default_locale: 'es' },
      after: { default_locale: 'fr' },
    });
  });

  it('does not invalidate the cache when a write in the transaction fails (rollback)', async () => {
    findManyMock.mockResolvedValue([]);
    upsertMock.mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error('db down'));
    await expect(
      putThemes(ctx, [ROLES.SUPER_ADMIN], 'u1', { defaultId: 'ocean', mode: 'dark' }),
    ).rejects.toThrow('db down');
    expect(redis.del).not.toHaveBeenCalledWith('system:settings:v1');
  });
});
