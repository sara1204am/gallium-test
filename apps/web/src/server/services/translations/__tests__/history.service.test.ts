/**
 * History service — list mapping + revert workflow.
 *
 * Revert creates a DRAFT inverse update plus a REVERT changeHistory row
 * referencing the source change. Verified by capturing the args passed to
 * the repo mocks.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { PrismaClient } from '@prisma/client';
import type { RequestContext } from '@/server/http/context';

vi.mock('@/server/repositories/translations/history.repo', () => ({
  list: vi.fn(),
  getByKey: vi.fn(),
  getById: vi.fn(),
  create: vi.fn(),
}));
vi.mock('@/server/repositories/translations/values.repo', () => ({
  getByKeyAndLang: vi.fn(),
  upsert: vi.fn(),
}));

import * as historyRepo from '@/server/repositories/translations/history.repo';
import * as valuesRepo from '@/server/repositories/translations/values.repo';
import { BadRequestError, NotFoundError } from '@/server/http/errors';
import { HistoryService } from '../history.service';

function makeCtx(): RequestContext {
  const prisma = {
    translation_language: {
      findUnique: vi.fn().mockResolvedValue({ id: 'lang-es' }),
    },
    $transaction: vi.fn(async (cb: (tx: unknown) => Promise<unknown>) => cb({})),
  } as unknown as PrismaClient;
  return {
    requestId: 'r1',
    ip: '127.0.0.1',
    prisma,
    prismaReplica: null,
    redis: {} as never,
    qc: {} as never,
    logger: { info: vi.fn(), error: vi.fn(), warn: vi.fn(), child: () => ({ info: vi.fn() }) } as never,
    user: { id: 'u1', email: 'a@b.com', roles: ['admin'], officeIds: [] },
  };
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe('HistoryService.list', () => {
  it('maps repository rows to DTOs', async () => {
    const ctx = makeCtx();
    vi.mocked(historyRepo.list).mockResolvedValue({
      rows: [
        {
          id: 'h1',
          createdAt: new Date('2024-01-01'),
          keyId: 'k1',
          key: { keyPath: 'app.title' },
          language: { code: 'en', name: 'English' },
          previousValue: 'old',
          newValue: 'new',
          changedBy: 'u1',
          changeType: 'UPDATE',
          versionId: null,
        } as never,
      ],
      total: 1,
    });
    const svc = new HistoryService(ctx);
    const out = await svc.list({ page: 1, pageSize: 10 });
    expect(out.total).toBe(1);
    expect(out.rows[0]).toMatchObject({
      keyPath: 'app.title',
      language: 'English',
      previousValue: 'old',
      newValue: 'new',
      changeType: 'UPDATE',
    });
  });

  it('resolves languageCode → languageId before delegating', async () => {
    const ctx = makeCtx();
    vi.mocked(historyRepo.list).mockResolvedValue({ rows: [], total: 0 });
    const svc = new HistoryService(ctx);
    await svc.list({ languageCode: 'es' });
    expect(ctx.prisma.translation_language.findUnique).toHaveBeenCalledWith({ where: { code: 'es' } });
    expect(historyRepo.list).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ languageId: 'lang-es' }),
    );
  });
});

describe('HistoryService.revert', () => {
  it('throws NotFoundError when the source change does not exist', async () => {
    const ctx = makeCtx();
    vi.mocked(historyRepo.getById).mockResolvedValue(null);
    const svc = new HistoryService(ctx);
    await expect(svc.revert('missing')).rejects.toBeInstanceOf(NotFoundError);
  });

  it('throws BadRequestError when the source change is not a value change', async () => {
    const ctx = makeCtx();
    vi.mocked(historyRepo.getById).mockResolvedValue({
      id: 'h1',
      keyId: 'k1',
      languageId: null,
      previousValue: null,
      newValue: 'v1',
    } as never);
    const svc = new HistoryService(ctx);
    await expect(svc.revert('h1')).rejects.toBeInstanceOf(BadRequestError);
  });

  it('writes an inverse DRAFT update and a REVERT history row', async () => {
    const ctx = makeCtx();
    vi.mocked(historyRepo.getById).mockResolvedValue({
      id: 'h1',
      keyId: 'k1',
      languageId: 'l1',
      previousValue: 'Sign in',
      newValue: 'PROBANDO',
    } as never);
    vi.mocked(valuesRepo.getByKeyAndLang).mockResolvedValue({ value: 'PROBANDO' } as never);
    vi.mocked(historyRepo.create).mockResolvedValue({ id: 'new-h' } as never);

    const svc = new HistoryService(ctx);
    await svc.revert('h1');

    expect(valuesRepo.upsert).toHaveBeenCalledWith(
      expect.anything(),
      'k1',
      'l1',
      { value: 'Sign in', status: 'DRAFT' },
    );
    expect(historyRepo.create).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        keyId: 'k1',
        languageId: 'l1',
        previousValue: 'PROBANDO',
        newValue: 'Sign in',
        changeType: 'REVERT',
        metadata: { revertedFrom: 'h1' },
      }),
    );
  });

  it('reverts to empty string when source.previousValue is null', async () => {
    const ctx = makeCtx();
    vi.mocked(historyRepo.getById).mockResolvedValue({
      id: 'h1',
      keyId: 'k1',
      languageId: 'l1',
      previousValue: null,
      newValue: 'first-write',
    } as never);
    vi.mocked(valuesRepo.getByKeyAndLang).mockResolvedValue({ value: 'first-write' } as never);

    const svc = new HistoryService(ctx);
    await svc.revert('h1');

    expect(valuesRepo.upsert).toHaveBeenCalledWith(
      expect.anything(),
      'k1',
      'l1',
      { value: '', status: 'DRAFT' },
    );
  });
});
