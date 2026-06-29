/**
 * Coverage-gap tests for log-purge.service.ts. The existing
 * `log-purge.service.test.ts` exercises `purgeLogsService` (auth/validation/
 * happy path/sanitize/archive-fails) and `listDeletionArchivesService` against
 * the `system_log` delegate only. This file covers:
 *  - the remaining `getModelOps` branches (each model maps count/fetch/del onto
 *    its own delegate; `retention_audit_log` filters on `ranAt`, not `createdAt`)
 *  - the `actor: null` branch in `listDeletionArchivesService` (null deletedById)
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { storage } from '../storage';
import * as actors from './_actors';

vi.mock('../storage', () => ({ storage: { put: vi.fn(), presign: vi.fn() } }));
vi.mock('../repositories/system-log.repository', () => ({ writeAppLog: vi.fn() }));
vi.mock('./_actors', () => ({ resolveLogActors: vi.fn() }));

import { purgeLogsService, listDeletionArchivesService } from './log-purge.service';
import type { RequestContext } from '../http/context';
import type { LogPurgeBody } from '../http/schemas/logs';

function makeDelegate() {
  return {
    count: vi.fn().mockResolvedValue(1),
    findMany: vi.fn().mockResolvedValue([{ id: '1' }]),
    deleteMany: vi.fn().mockResolvedValue({ count: 1 }),
  };
}

// One ctx whose prisma exposes EVERY model the switch can dispatch to, so we can
// purge each `model` value and assert the right delegate + `where` key was used.
function makeCtx(delegates: Record<string, ReturnType<typeof makeDelegate>>) {
  return {
    requestId: 'r1',
    ip: '127.0.0.1',
    prisma: {
      ...delegates,
      log_deletion_archive: { create: vi.fn().mockResolvedValue({}), findMany: vi.fn() },
    } as never,
    logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } as never,
    user: { id: 'u1', email: 'a@b.com', roles: ['super_admin'], officeIds: ['o1'] },
  } as unknown as RequestContext;
}

const body = (model: LogPurgeBody['model']): LogPurgeBody =>
  ({
    model,
    from: '2026-01-01T00:00:00.000Z',
    to: '2026-02-01T00:00:00.000Z',
    reason: 'cleanup',
    fileName: 'purge',
  }) as unknown as LogPurgeBody;

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(storage.presign).mockResolvedValue('https://signed/url');
  vi.mocked(storage.put).mockResolvedValue(undefined as never);
});

// Every model in the LogPurgeBody union → the delegate name it must dispatch to.
const CREATED_AT_MODELS = [
  'system_log',
  'unified_application_log',
  'audit_access_log',
  'user_login_log',
  'entity_audit_log',
  'session',
  'dms_log',
  'library_log',
  'comms_log',
  'ai_prompt_log',
  'anonymizer_log',
] as const;

describe('getModelOps — every createdAt-keyed model dispatches to its delegate', () => {
  it.each(CREATED_AT_MODELS)('purges %s via its own delegate with a createdAt range', async (model) => {
    const delegate = makeDelegate();
    const ctx = makeCtx({ [model]: delegate });
    const res = await purgeLogsService(ctx, body(model));
    expect(res).toMatchObject({ deletedCount: 1, archiveKey: `log-archives/${model}/purge.json` });
    expect(delegate.count).toHaveBeenCalledWith({ where: { createdAt: { gte: expect.any(Date), lte: expect.any(Date) } } });
    expect(delegate.deleteMany).toHaveBeenCalledWith({ where: { createdAt: { gte: expect.any(Date), lte: expect.any(Date) } } });
  });
});

describe('getModelOps — retention_audit_log filters on ranAt (not createdAt)', () => {
  it('uses the ranAt range for count / fetch / del', async () => {
    const delegate = makeDelegate();
    const ctx = makeCtx({ retention_audit_log: delegate });
    await purgeLogsService(ctx, body('retention_audit_log'));
    expect(delegate.count).toHaveBeenCalledWith({ where: { ranAt: { gte: expect.any(Date), lte: expect.any(Date) } } });
    expect(delegate.findMany).toHaveBeenCalledWith({ where: { ranAt: { gte: expect.any(Date), lte: expect.any(Date) } }, orderBy: { id: 'asc' } });
    expect(delegate.deleteMany).toHaveBeenCalledWith({ where: { ranAt: { gte: expect.any(Date), lte: expect.any(Date) } } });
  });
});

describe('listDeletionArchivesService — null actor', () => {
  it('maps a row with no deletedById to actor: null', async () => {
    const ctx = makeCtx({});
    vi.mocked(ctx.prisma.log_deletion_archive.findMany).mockResolvedValue([
      {
        id: 'arch-1', model: 'system_log', fromDate: new Date('2026-01-01'),
        toDate: new Date('2026-02-01'), deletedCount: 5, fileName: 'jan.json',
        reason: 'cleanup', createdAt: new Date('2026-02-02'),
        deletedById: null, archiveKey: 'log-archives/system_log/jan.json',
      },
    ] as never);
    vi.mocked(actors.resolveLogActors).mockResolvedValue(new Map());

    const { items } = await listDeletionArchivesService(ctx);
    expect(items[0]).toMatchObject({ id: 'arch-1', actor: null, downloadUrl: 'https://signed/url' });
  });
});
