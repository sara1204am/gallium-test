import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as acl from '../auth/acl';
import * as repo from '../repositories/translation.repository';

vi.mock('../auth/acl', () => ({ enforce: vi.fn() }));

vi.mock('../repositories/translation.repository', () => ({
  deleteTranslation: vi.fn(),
  findTranslationById: vi.fn(),
  getModuleMap: vi.fn(),
  listTranslations: vi.fn(),
  updateTranslationValue: vi.fn(),
  upsertTranslation: vi.fn(),
}));

import {
  listTranslationsService,
  upsertTranslationService,
  updateTranslationService,
  deleteTranslationService,
  getModuleMapService,
} from './translation.service';
import { ForbiddenError, NotFoundError } from '../http/errors';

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

const roles = ['admin'];

const fakeTranslation = {
  id: 'tr1',
  module: 'common',
  lang: 'es',
  key: 'hello',
  value: 'Hola',
  updatedAt: new Date(),
  updatedBy: 'u1',
};

beforeEach(() => {
  vi.mocked(acl.enforce).mockReset();
  for (const fn of Object.values(repo)) {
    if (typeof fn === 'function') vi.mocked(fn as ReturnType<typeof vi.fn>).mockReset();
  }
});

describe('translation.service — read', () => {
  it('listTranslationsService throws ForbiddenError when read denied', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(false);
    await expect(listTranslationsService(ctx, roles, { limit: 10, offset: 0 })).rejects.toBeInstanceOf(ForbiddenError);
  });

  it('listTranslationsService returns translations when permitted', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(repo.listTranslations).mockResolvedValue({ rows: [fakeTranslation], total: 1 } as never);
    await expect(listTranslationsService(ctx, roles, { limit: 10, offset: 0 })).resolves.toBeDefined();
  });

  it('getModuleMapService returns key-value map', async () => {
    vi.mocked(repo.getModuleMap).mockResolvedValue({ hello: 'Hola' } as never);
    const result = await getModuleMapService(ctx, 'common', 'es');
    expect(result).toMatchObject({ hello: 'Hola' });
  });
});

describe('translation.service — write', () => {
  it('upsertTranslationService throws ForbiddenError when write denied', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(false);
    await expect(
      upsertTranslationService(ctx, roles, { module: 'common', lang: 'es', key: 'hello', value: 'Hola' }),
    ).rejects.toBeInstanceOf(ForbiddenError);
  });

  it('upsertTranslationService upserts when permitted', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(repo.upsertTranslation).mockResolvedValue(fakeTranslation as never);
    await expect(
      upsertTranslationService(ctx, roles, { module: 'common', lang: 'es', key: 'hello', value: 'Hola' }),
    ).resolves.toBeDefined();
  });

  it('updateTranslationService throws ForbiddenError when write denied', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(false);
    await expect(updateTranslationService(ctx, roles, 'tr1', 'Hola')).rejects.toBeInstanceOf(ForbiddenError);
  });

  it('updateTranslationService throws NotFoundError when not found', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(repo.findTranslationById).mockResolvedValue(null);
    await expect(updateTranslationService(ctx, roles, 'missing', 'Hola')).rejects.toBeInstanceOf(NotFoundError);
  });

  it('updateTranslationService updates when permitted and found', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(repo.findTranslationById).mockResolvedValue(fakeTranslation as never);
    vi.mocked(repo.updateTranslationValue).mockResolvedValue(fakeTranslation as never);
    await expect(updateTranslationService(ctx, roles, 'tr1', 'Hola')).resolves.toBeDefined();
  });

  it('deleteTranslationService throws ForbiddenError when write denied', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(false);
    await expect(deleteTranslationService(ctx, roles, 'tr1')).rejects.toBeInstanceOf(ForbiddenError);
  });

  it('deleteTranslationService throws NotFoundError when not found', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(repo.findTranslationById).mockResolvedValue(null);
    await expect(deleteTranslationService(ctx, roles, 'missing')).rejects.toBeInstanceOf(NotFoundError);
  });

  it('deleteTranslationService deletes when permitted and found', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(repo.findTranslationById).mockResolvedValue(fakeTranslation as never);
    vi.mocked(repo.deleteTranslation).mockResolvedValue(undefined as never);
    await expect(deleteTranslationService(ctx, roles, 'tr1')).resolves.toMatchObject({ id: 'tr1' });
  });
});
