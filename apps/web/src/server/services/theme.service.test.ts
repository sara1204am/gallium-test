import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as acl from '../auth/acl';
import * as themeRepo from '../repositories/app-theme.repository';

vi.mock('../auth/acl', () => ({ enforce: vi.fn() }));

vi.mock('../repositories/app-theme.repository', () => ({
  findGlobalTheme: vi.fn(),
  findTheme: vi.fn(),
  upsertTheme: vi.fn(),
}));

vi.mock('../redis', () => ({
  redis: { publish: vi.fn().mockResolvedValue(undefined) },
}));

import { getTheme, getEffectiveTheme, upsertThemeService } from './theme.service';
import { ForbiddenError } from '../http/errors';

const ctx = {
  requestId: 'r1',
  ip: '127.0.0.1',
  prisma: {} as never,
  prismaReplica: null,
  redis: {} as never,
  qc: {} as never,
  logger: { info: vi.fn(), error: vi.fn(), child: () => ({ info: vi.fn() }) } as never,
  user: { id: 'u1', email: 'a@b.com', roles: ['admin'], officeIds: [] },
};

const fakeThemeRow = {
  id: 't1',
  officeId: null,
  primary: '#2563eb',
  primaryFg: '#ffffff',
  bg: '#ffffff',
  fg: '#0f172a',
  border: '#e2e8f0',
  muted: '#64748b',
  danger: '#ef4444',
  radius: '6px',
  updatedAt: new Date(),
  updatedBy: 'u1',
};

const upsertInput = {
  primary: '#000000',
  primaryFg: '#ffffff',
  bg: '#ffffff',
  fg: '#000000',
  border: '#cccccc',
  muted: '#888888',
  danger: '#ff0000',
  radius: '4px',
};

beforeEach(() => {
  vi.mocked(acl.enforce).mockReset();
  vi.mocked(themeRepo.findGlobalTheme).mockReset();
  vi.mocked(themeRepo.findTheme).mockReset();
  vi.mocked(themeRepo.upsertTheme).mockReset();
});

describe('theme.service — getTheme', () => {
  it('returns null when no global theme exists', async () => {
    vi.mocked(themeRepo.findGlobalTheme).mockResolvedValue(null);
    const result = await getTheme(ctx, null);
    expect(result).toBeNull();
  });

  it('returns global theme DTO when found', async () => {
    vi.mocked(themeRepo.findGlobalTheme).mockResolvedValue(fakeThemeRow as never);
    const result = await getTheme(ctx, null);
    expect(result?.primary).toBe('#2563eb');
  });

  it('falls back to global theme when office theme not found', async () => {
    vi.mocked(themeRepo.findTheme).mockResolvedValue(null);
    vi.mocked(themeRepo.findGlobalTheme).mockResolvedValue(fakeThemeRow as never);
    const result = await getTheme(ctx, 'o1');
    expect(result?.id).toBe('t1');
  });
});

describe('theme.service — getEffectiveTheme', () => {
  it('returns default theme when no theme in DB', async () => {
    vi.mocked(themeRepo.findGlobalTheme).mockResolvedValue(null);
    const result = await getEffectiveTheme(ctx, null);
    expect(result.primary).toBe('#2563eb');
    expect(result.officeId).toBeNull();
  });

  it('returns DB theme when found', async () => {
    vi.mocked(themeRepo.findGlobalTheme).mockResolvedValue(fakeThemeRow as never);
    const result = await getEffectiveTheme(ctx, null);
    expect(result.primary).toBe('#2563eb');
  });
});

describe('theme.service — upsertTheme', () => {
  it('throws ForbiddenError when admin denied', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(false);
    await expect(
      upsertThemeService(ctx, ['user'], null, 'u1', upsertInput),
    ).rejects.toBeInstanceOf(ForbiddenError);
  });

  it('returns updated theme DTO when permitted', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(themeRepo.upsertTheme).mockResolvedValue(fakeThemeRow as never);
    const result = await upsertThemeService(ctx, ['admin'], null, 'u1', upsertInput);
    expect(result.id).toBe('t1');
  });
});
