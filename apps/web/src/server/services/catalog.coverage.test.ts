// Top-up coverage for catalog.service exports NOT exercised by
// catalog.service.test.ts: getCatalogByCodeService, reorderCatalogTreeService,
// getCatalogOverlapService, cloneCatalogService, bulkCatalogItemsService,
// publishCatalogChanged, plus the listItems/createItem happy paths.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as acl from '../auth/acl';
import * as repo from '../repositories/catalog.repository';
import * as ai from './catalog-ai.service';

vi.mock('../auth/acl', () => ({ enforce: vi.fn() }));

vi.mock('../system-settings/runtime', () => ({
  getRuntimeValue: vi.fn().mockResolvedValue(600),
}));

vi.mock('./catalog-ai.service', () => ({
  catalogTranslateField: vi.fn(),
}));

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
  getCatalogByCodeService,
  reorderCatalogTreeService,
  getCatalogOverlapService,
  cloneCatalogService,
  bulkCatalogItemsService,
  publishCatalogChanged,
  listItemsService,
  createItemService,
} from './catalog.service';
import { ConflictError, ForbiddenError, NotFoundError } from '../http/errors';

const loggerMock = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), child: () => ({ info: vi.fn() }) };
const redisPublish = vi.fn().mockResolvedValue(undefined);

const ctx = {
  requestId: 'r1',
  ip: '127.0.0.1',
  prisma: {} as never,
  prismaReplica: null,
  redis: { publish: redisPublish } as never,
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
  description: null,
  officeId: null,
  parentCatalogId: null,
  nameTranslations: null,
  descriptionTranslations: null,
  softDelete: false,
  createdAt: new Date(),
  dependsOn: [] as { parent: { id: string } }[],
} as unknown as import('../repositories/catalog.repository').CatalogRow;

const fakeItem = {
  id: 'i1',
  catalogId: 'c1',
  code: 'MX',
  label: 'Mexico',
  labelTranslations: null,
  parentItemId: null,
  sortOrder: 0,
  active: true,
  objectField: null,
  softDelete: false,
  createdAt: new Date(),
} as unknown as import('../repositories/catalog.repository').CatalogItemRow;

beforeEach(() => {
  vi.mocked(acl.enforce).mockReset();
  for (const fn of Object.values(repo)) {
    if (typeof fn === 'function') vi.mocked(fn as ReturnType<typeof vi.fn>).mockReset();
  }
  vi.mocked(ai.catalogTranslateField).mockReset();
  redisPublish.mockClear();
  redisPublish.mockResolvedValue(undefined);
});

describe('catalog.service — getCatalogByCodeService', () => {
  it('throws NotFoundError when the code is unknown', async () => {
    vi.mocked(repo.findCatalogByCode).mockResolvedValue(null);
    await expect(getCatalogByCodeService(ctx, 'NOPE')).rejects.toBeInstanceOf(NotFoundError);
  });

  it('returns the catalog when found', async () => {
    vi.mocked(repo.findCatalogByCode).mockResolvedValue(fakeCatalog as never);
    await expect(getCatalogByCodeService(ctx, 'COUNTRY')).resolves.toMatchObject({ id: 'c1' });
  });
});

describe('catalog.service — publishCatalogChanged', () => {
  it('publishes to the office-scoped channel', () => {
    publishCatalogChanged(ctx, { catalogId: 'c1', code: 'X', scope: 'office-9', reason: 'create' });
    expect(redisPublish).toHaveBeenCalledWith('catalog:changed:office-9', expect.any(String));
  });

  it('falls back to the global channel when scope is empty', () => {
    publishCatalogChanged(ctx, { scope: '', reason: 'reorder' });
    expect(redisPublish).toHaveBeenCalledWith('catalog:changed:global', expect.any(String));
  });

  it('swallows a synchronous redis failure (fire-and-forget)', () => {
    redisPublish.mockImplementationOnce(() => {
      throw new Error('redis down');
    });
    expect(() => publishCatalogChanged(ctx, { scope: 'global', reason: 'create' })).not.toThrow();
    expect(loggerMock.warn).toHaveBeenCalled();
  });
});

describe('catalog.service — reorderCatalogTreeService', () => {
  it('requires admin', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(false);
    await expect(reorderCatalogTreeService(ctx, [])).rejects.toBeInstanceOf(ForbiddenError);
  });

  it('mirrors parent changes into the dependency DAG and returns the updated count', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    // existing parent is null; node moves under p1 → adds a dependency edge.
    vi.mocked(repo.findCatalogById).mockResolvedValue({ ...fakeCatalog, id: 'n1', parentCatalogId: null } as never);
    vi.mocked(repo.reorderCatalogTree).mockResolvedValue(1);
    const count = await reorderCatalogTreeService(ctx, [
      { id: 'n1', parentCatalogId: 'p1', sortOrder: 0 },
    ]);
    expect(count).toBe(1);
    expect(repo.addCatalogDependency).toHaveBeenCalledWith({}, 'n1', 'p1');
  });
});

describe('catalog.service — getCatalogOverlapService', () => {
  it('throws NotFoundError when the catalog is missing', async () => {
    vi.mocked(repo.findCatalogById).mockResolvedValue(null);
    await expect(getCatalogOverlapService(ctx, 'missing')).rejects.toBeInstanceOf(NotFoundError);
  });

  it('returns overlap rows when found', async () => {
    vi.mocked(repo.findCatalogById).mockResolvedValue(fakeCatalog as never);
    vi.mocked(repo.findCatalogOverlap).mockResolvedValue([
      { catalogId: 'c2', code: 'STATE', name: 'States', count: 3, sharedCodes: ['MX'] },
    ]);
    const res = await getCatalogOverlapService(ctx, 'c1');
    expect(res).toHaveLength(1);
  });
});

describe('catalog.service — listItemsService / createItemService happy paths', () => {
  it('listItemsService returns items for an existing catalog', async () => {
    vi.mocked(repo.findCatalogById).mockResolvedValue(fakeCatalog as never);
    vi.mocked(repo.findItemsByCatalog).mockResolvedValue([fakeItem] as never);
    const res = await listItemsService(ctx, 'c1', {});
    expect(res).toHaveLength(1);
  });

  it('createItemService throws NotFoundError when the parent item is missing', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(repo.findCatalogById).mockResolvedValue(fakeCatalog as never);
    vi.mocked(repo.checkItemCodeExists).mockResolvedValue(false as never);
    vi.mocked(repo.findItemById).mockResolvedValue(null);
    await expect(
      createItemService(ctx, 'c1', { code: 'NEW', parentItemId: 'missing' }),
    ).rejects.toMatchObject({ code: 'parent_item_not_found' });
  });

  it('createItemService creates the item and broadcasts', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(repo.findCatalogById).mockResolvedValue(fakeCatalog as never);
    vi.mocked(repo.checkItemCodeExists).mockResolvedValue(false as never);
    vi.mocked(repo.createItem).mockResolvedValue(fakeItem as never);
    const res = await createItemService(ctx, 'c1', { code: 'MX', label: 'Mexico' });
    expect(res).toMatchObject({ id: 'i1' });
    expect(redisPublish).toHaveBeenCalled();
  });
});

describe('catalog.service — cloneCatalogService', () => {
  it('throws NotFoundError when the source catalog is missing', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(repo.findCatalogById).mockResolvedValue(null);
    await expect(
      cloneCatalogService(ctx, { catalogId: 'src', newCode: 'NEW' }),
    ).rejects.toBeInstanceOf(NotFoundError);
  });

  it('throws ConflictError when the new code is taken', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(repo.findCatalogById).mockResolvedValue(fakeCatalog as never);
    vi.mocked(repo.checkCatalogCodeExists).mockResolvedValue(true as never);
    await expect(
      cloneCatalogService(ctx, { catalogId: 'c1', newCode: 'TAKEN' }),
    ).rejects.toBeInstanceOf(ConflictError);
  });

  it('deep-clones items and resolves parent links', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    // source lookup, then the final findCatalogById(clone.id).
    vi.mocked(repo.findCatalogById)
      .mockResolvedValueOnce(fakeCatalog as never) // source
      .mockResolvedValue({ ...fakeCatalog, id: 'clone-1', code: 'NEW' } as never); // clone read-back
    vi.mocked(repo.checkCatalogCodeExists).mockResolvedValue(false as never);

    const catalogCreate = vi.fn().mockResolvedValue({ id: 'clone-1' });
    const itemFindMany = vi.fn().mockResolvedValue([
      { id: 'old-parent', code: 'P', label: 'Parent', labelTranslations: null, sortOrder: 0, parentItemId: null },
      { id: 'old-child', code: 'C', label: 'Child', labelTranslations: null, sortOrder: 1, parentItemId: 'old-parent' },
    ]);
    const itemUpdate = vi.fn().mockResolvedValue({});
    (ctx.prisma as Record<string, unknown>).catalog = { create: catalogCreate };
    (ctx.prisma as Record<string, unknown>).catalog_item = { findMany: itemFindMany, update: itemUpdate };

    // createItem returns distinct new ids so the parent map resolves.
    vi.mocked(repo.createItem)
      .mockResolvedValueOnce({ ...fakeItem, id: 'new-parent' } as never)
      .mockResolvedValueOnce({ ...fakeItem, id: 'new-child' } as never);

    const res = await cloneCatalogService(ctx, { catalogId: 'c1', newCode: 'NEW', newName: 'New' });
    expect(res).toMatchObject({ id: 'clone-1' });
    expect(repo.createItem).toHaveBeenCalledTimes(2);
    // The child's parent link is rewired to the cloned parent id.
    expect(itemUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'new-child' },
        data: expect.objectContaining({ parentItemId: 'new-parent' }),
      }),
    );
    delete (ctx.prisma as Record<string, unknown>).catalog;
    delete (ctx.prisma as Record<string, unknown>).catalog_item;
  });
});

describe('catalog.service — bulkCatalogItemsService', () => {
  it('requires write', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(false);
    await expect(
      bulkCatalogItemsService(ctx, { action: 'activate', itemIds: ['i1'] }),
    ).rejects.toBeInstanceOf(ForbiddenError);
  });

  it('activate: reports per-item success', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(repo.updateItem).mockResolvedValue(fakeItem as never);
    const res = await bulkCatalogItemsService(ctx, { action: 'activate', itemIds: ['i1', 'i2'] });
    expect(res).toEqual([
      { id: 'i1', ok: true },
      { id: 'i2', ok: true },
    ]);
    expect(repo.updateItem).toHaveBeenCalledWith({}, 'i1', { active: true });
  });

  it('activate: captures a per-item failure without aborting the batch', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(repo.updateItem)
      .mockRejectedValueOnce(new Error('boom'))
      .mockResolvedValueOnce(fakeItem as never);
    const res = await bulkCatalogItemsService(ctx, { action: 'deactivate', itemIds: ['bad', 'i2'] });
    expect(res[0]).toEqual({ id: 'bad', ok: false, error: 'boom' });
    expect(res[1]).toEqual({ id: 'i2', ok: true });
  });

  it('delete: soft-deletes each item', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(repo.softDeleteItem).mockResolvedValue(undefined);
    const res = await bulkCatalogItemsService(ctx, { action: 'delete', itemIds: ['i1'] });
    expect(res).toEqual([{ id: 'i1', ok: true }]);
    expect(repo.softDeleteItem).toHaveBeenCalledWith({}, 'i1');
  });

  it('translate: throws NotFoundError when the catalog is missing', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(repo.findCatalogById).mockResolvedValue(null);
    await expect(
      bulkCatalogItemsService(ctx, { action: 'translate', itemIds: ['i1'], catalogId: 'c1' }),
    ).rejects.toBeInstanceOf(NotFoundError);
  });

  it('translate: fills missing translations via the AI helper', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(repo.findCatalogById).mockResolvedValue(fakeCatalog as never);
    vi.mocked(repo.findItemById).mockResolvedValue({ ...fakeItem, label: 'Mexico', labelTranslations: null } as never);
    vi.mocked(ai.catalogTranslateField).mockResolvedValue({ en: 'Mexico', fr: 'Mexique', pt: 'México' });
    vi.mocked(repo.updateItem).mockResolvedValue(fakeItem as never);
    const res = await bulkCatalogItemsService(ctx, {
      action: 'translate', itemIds: ['i1'], catalogId: 'c1', sourceLang: 'es',
    });
    expect(res).toEqual([{ id: 'i1', ok: true }]);
    expect(ai.catalogTranslateField).toHaveBeenCalled();
    expect(repo.updateItem).toHaveBeenCalled();
  });
});
