import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as acl from '../auth/acl';
import * as repo from '../repositories/report-definition.repository';

vi.mock('../auth/acl', () => ({ enforce: vi.fn() }));

vi.mock('../repositories/report-definition.repository', () => ({
  listDefinitions: vi.fn(),
  findDefinitionById: vi.fn(),
  createDefinition: vi.fn(),
  updateDefinition: vi.fn(),
  publishDefinition: vi.fn(),
  softDeleteDefinition: vi.fn(),
  listDefinitionHistory: vi.fn(),
}));

import {
  listDefinitionsService,
  getDefinitionService,
  createDefinitionService,
  updateDefinitionService,
  publishDefinitionService,
  deleteDefinitionService,
  getDefinitionHistoryService,
} from './report-definition.service';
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

const fakeDef = { id: 'd1', name: 'Q1 Report', status: 'draft', createdAt: new Date() };

beforeEach(() => {
  vi.mocked(acl.enforce).mockReset();
  for (const fn of Object.values(repo)) {
    if (typeof fn === 'function') vi.mocked(fn as ReturnType<typeof vi.fn>).mockReset();
  }
});

describe('report-definition.service — read', () => {
  it('listDefinitionsService throws ForbiddenError when read denied', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(false);
    await expect(listDefinitionsService(ctx, { limit: 10 })).rejects.toBeInstanceOf(ForbiddenError);
  });

  it('listDefinitionsService returns definitions when permitted', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(repo.listDefinitions).mockResolvedValue({ rows: [fakeDef], nextCursor: null } as never);
    await expect(listDefinitionsService(ctx, { limit: 10 })).resolves.toBeDefined();
  });

  it('getDefinitionService throws ForbiddenError when read denied', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(false);
    await expect(getDefinitionService(ctx, 'd1')).rejects.toBeInstanceOf(ForbiddenError);
  });

  it('getDefinitionService throws NotFoundError when not found', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(repo.findDefinitionById).mockResolvedValue(null);
    await expect(getDefinitionService(ctx, 'missing')).rejects.toBeInstanceOf(NotFoundError);
  });

  it('getDefinitionService returns definition when found', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(repo.findDefinitionById).mockResolvedValue(fakeDef as never);
    await expect(getDefinitionService(ctx, 'd1')).resolves.toMatchObject({ id: 'd1' });
  });
});

describe('report-definition.service — write', () => {
  it('createDefinitionService throws ForbiddenError when write denied', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(false);
    await expect(createDefinitionService(ctx, { name: 'X' } as never)).rejects.toBeInstanceOf(ForbiddenError);
  });

  it('updateDefinitionService throws NotFoundError when not found', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(repo.findDefinitionById).mockResolvedValue(null);
    await expect(updateDefinitionService(ctx, 'missing', { name: 'Y' })).rejects.toBeInstanceOf(NotFoundError);
  });

  it('publishDefinitionService throws NotFoundError when not found', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(repo.findDefinitionById).mockResolvedValue(null);
    await expect(publishDefinitionService(ctx, 'missing')).rejects.toBeInstanceOf(NotFoundError);
  });
});

describe('report-definition.service — admin delete', () => {
  it('deleteDefinitionService throws ForbiddenError when admin denied', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(false);
    await expect(deleteDefinitionService(ctx, 'd1')).rejects.toBeInstanceOf(ForbiddenError);
  });

  it('deleteDefinitionService throws NotFoundError when not found', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(repo.findDefinitionById).mockResolvedValue(null);
    await expect(deleteDefinitionService(ctx, 'missing')).rejects.toBeInstanceOf(NotFoundError);
  });

  it('deleteDefinitionService soft-deletes when permitted and found', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(repo.findDefinitionById).mockResolvedValue(fakeDef as never);
    vi.mocked(repo.softDeleteDefinition).mockResolvedValue(undefined);
    await expect(deleteDefinitionService(ctx, 'd1')).resolves.toBeUndefined();
    expect(repo.softDeleteDefinition).toHaveBeenCalledWith({}, 'd1');
  });
});

describe('report-definition.service — history', () => {
  it('getDefinitionHistoryService throws ForbiddenError when read denied', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(false);
    await expect(getDefinitionHistoryService(ctx, 'd1')).rejects.toBeInstanceOf(ForbiddenError);
  });

  it('getDefinitionHistoryService returns history when permitted', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(repo.listDefinitionHistory).mockResolvedValue([] as never);
    await expect(getDefinitionHistoryService(ctx, 'd1')).resolves.toEqual([]);
  });
});
