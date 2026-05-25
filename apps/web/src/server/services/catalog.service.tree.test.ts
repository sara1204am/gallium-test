import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as acl from '../auth/acl';
import * as repo from '../repositories/catalog.repository';

vi.mock('../auth/acl', () => ({ enforce: vi.fn() }));

vi.mock('../repositories/catalog.repository', () => ({
  findAllCatalogs: vi.fn(),
  findCatalogById: vi.fn(),
  findCatalogByCode: vi.fn(),
  checkCatalogCodeExists: vi.fn(),
  createCatalog: vi.fn(),
  updateCatalog: vi.fn(),
  softDeleteCatalog: vi.fn(),
  addCatalogDependency: vi.fn(),
  removeCatalogDependency: vi.fn(),
  reorderCatalogTree: vi.fn(),
  findCatalogOverlap: vi.fn(),
  findItemsByCatalog: vi.fn(),
  findItemById: vi.fn(),
  checkItemCodeExists: vi.fn(),
  createItem: vi.fn(),
  updateItem: vi.fn(),
  softDeleteItem: vi.fn(),
}));

import {
  createCatalogService,
  updateCatalogService,
  reorderCatalogTreeService,
  getCatalogOverlapService,
} from './catalog.service';
import { NotFoundError } from '../http/errors';

const loggerMock = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), child: () => ({ info: vi.fn() }) };

const ctxWithUser = {
  requestId: 'r1',
  ip: '127.0.0.1',
  prisma: {} as never,
  prismaReplica: null,
  redis: {} as never,
  qc: {
    key: vi.fn((m: string) => `qc:${m}`),
    wrap: vi.fn((_k: string, _ttl: number, fn: () => Promise<unknown>) => fn()),
    invalidate: vi.fn().mockResolvedValue(undefined),
  } as never,
  logger: loggerMock as never,
  user: { id: 'u1', email: 'a@b.com', roles: ['admin'], officeIds: [] },
};

const fakeCatalog = {
  id: 'c1',
  code: 'COUNTRY',
  name: 'Countries',
  nameTranslations: null,
  description: null,
  descriptionTranslations: null,
  officeId: null,
  parentCatalogId: null,
  sortOrder: 0,
  icon: null,
  softDelete: false,
  createdAt: new Date(),
  _count: { items: 0 },
  dependsOn: [],
} as import('../repositories/catalog.repository').CatalogRow;

beforeEach(() => {
  vi.mocked(acl.enforce).mockReset();
  for (const fn of Object.values(repo)) {
    if (typeof fn === 'function') vi.mocked(fn as ReturnType<typeof vi.fn>).mockReset();
  }
});

describe('catalog.service — structural dependency mirroring', () => {
  it('createCatalogService with parentCatalogId mirrors the parent into the dependency DAG', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(repo.checkCatalogCodeExists).mockResolvedValue(false as never);
    const created = { ...fakeCatalog, id: 'child', parentCatalogId: 'parent' };
    vi.mocked(repo.createCatalog).mockResolvedValue(created as never);
    vi.mocked(repo.addCatalogDependency).mockResolvedValue(undefined);

    await createCatalogService(ctxWithUser, { code: 'STATE', parentCatalogId: 'parent' });

    expect(repo.addCatalogDependency).toHaveBeenCalledTimes(1);
    expect(repo.addCatalogDependency).toHaveBeenCalledWith(expect.anything(), 'child', 'parent');
    expect(repo.removeCatalogDependency).not.toHaveBeenCalled();
  });

  it('createCatalogService without parentCatalogId does not touch the dependency DAG', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(repo.checkCatalogCodeExists).mockResolvedValue(false as never);
    vi.mocked(repo.createCatalog).mockResolvedValue(fakeCatalog as never);

    await createCatalogService(ctxWithUser, { code: 'COUNTRY' });

    expect(repo.addCatalogDependency).not.toHaveBeenCalled();
    expect(repo.removeCatalogDependency).not.toHaveBeenCalled();
  });

  it('updateCatalogService changing parent from P0 to P removes the old edge then adds the new', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    const existing = { ...fakeCatalog, id: 'child', parentCatalogId: 'P0' };
    vi.mocked(repo.findCatalogById).mockResolvedValue(existing as never);
    vi.mocked(repo.updateCatalog).mockResolvedValue({ ...existing, parentCatalogId: 'P' } as never);
    vi.mocked(repo.removeCatalogDependency).mockResolvedValue(undefined);
    vi.mocked(repo.addCatalogDependency).mockResolvedValue(undefined);

    await updateCatalogService(ctxWithUser, 'child', { parentCatalogId: 'P' });

    expect(repo.removeCatalogDependency).toHaveBeenCalledWith(expect.anything(), 'child', 'P0');
    expect(repo.addCatalogDependency).toHaveBeenCalledWith(expect.anything(), 'child', 'P');

    const removeOrder = vi.mocked(repo.removeCatalogDependency).mock.invocationCallOrder[0];
    const addOrder = vi.mocked(repo.addCatalogDependency).mock.invocationCallOrder[0];
    expect(removeOrder!).toBeLessThan(addOrder!);
  });

  it('updateCatalogService with no parentCatalogId in input leaves the dependency DAG untouched', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    const existing = { ...fakeCatalog, id: 'child', parentCatalogId: 'P0' };
    vi.mocked(repo.findCatalogById).mockResolvedValue(existing as never);
    vi.mocked(repo.updateCatalog).mockResolvedValue(existing as never);

    await updateCatalogService(ctxWithUser, 'child', { name: 'Renamed' });

    expect(repo.removeCatalogDependency).not.toHaveBeenCalled();
    expect(repo.addCatalogDependency).not.toHaveBeenCalled();
  });
});

describe('catalog.service — reorderCatalogTreeService', () => {
  it('mirrors changed parents then delegates to reorderCatalogTree and returns the count', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(repo.findCatalogById).mockResolvedValue(
      { ...fakeCatalog, id: 'n1', parentCatalogId: null } as never,
    );
    vi.mocked(repo.addCatalogDependency).mockResolvedValue(undefined);
    vi.mocked(repo.reorderCatalogTree).mockResolvedValue(1 as never);

    const updated = await reorderCatalogTreeService(ctxWithUser, [
      { id: 'n1', parentCatalogId: 'p1', sortOrder: 0 },
    ]);

    expect(repo.addCatalogDependency).toHaveBeenCalledWith(expect.anything(), 'n1', 'p1');
    expect(repo.reorderCatalogTree).toHaveBeenCalledTimes(1);
    expect(updated).toBe(1);
  });
});

describe('catalog.service — getCatalogOverlapService', () => {
  it('throws NotFoundError when the catalog does not exist', async () => {
    vi.mocked(repo.findCatalogById).mockResolvedValue(null);
    await expect(getCatalogOverlapService(ctxWithUser, 'missing')).rejects.toBeInstanceOf(NotFoundError);
  });

  it('returns overlap rows when the catalog exists', async () => {
    vi.mocked(repo.findCatalogById).mockResolvedValue(fakeCatalog as never);
    const overlap = [
      { catalogId: 'c2', code: 'STATE', name: 'States', count: 3, sharedCodes: ['a', 'b', 'c'] },
    ];
    vi.mocked(repo.findCatalogOverlap).mockResolvedValue(overlap as never);

    await expect(getCatalogOverlapService(ctxWithUser, 'c1')).resolves.toEqual(overlap);
  });
});
