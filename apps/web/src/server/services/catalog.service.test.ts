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
  findItemsByCatalog: vi.fn(),
  findItemById: vi.fn(),
  checkItemCodeExists: vi.fn(),
  createItem: vi.fn(),
  updateItem: vi.fn(),
  softDeleteItem: vi.fn(),
}));

import {
  listCatalogsService,
  getCatalogService,
  createCatalogService,
  updateCatalogService,
  deleteCatalogService,
  addDependencyService,
  removeDependencyService,
  listItemsService,
  createItemService,
  updateItemService,
  deleteItemService,
} from './catalog.service';
import { BadRequestError, ConflictError, ForbiddenError, NotFoundError } from '../http/errors';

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

const ctxNoUser = { ...ctxWithUser, user: undefined };

const fakeCatalog = {
  id: 'c1',
  code: 'COUNTRY',
  name: 'Countries',
  description: null,
  officeId: null,
  softDelete: false,
  createdAt: new Date(),
  dependsOn: [] as { parent: { id: string } }[],
} as import('../repositories/catalog.repository').CatalogRow;

const fakeItem = {
  id: 'i1',
  catalogId: 'c1',
  code: 'MX',
  label: 'Mexico',
  parentItemId: null,
  sortOrder: 0,
  active: true,
  objectField: null,
  softDelete: false,
  createdAt: new Date(),
} as import('../repositories/catalog.repository').CatalogItemRow;

beforeEach(() => {
  vi.mocked(acl.enforce).mockReset();
  for (const fn of Object.values(repo)) {
    if (typeof fn === 'function') vi.mocked(fn as ReturnType<typeof vi.fn>).mockReset();
  }
});

describe('catalog.service — read (no user)', () => {
  it('listCatalogsService throws ForbiddenError when no user', async () => {
    await expect(listCatalogsService(ctxNoUser as never)).rejects.toBeInstanceOf(ForbiddenError);
  });

  it('getCatalogService throws ForbiddenError when no user', async () => {
    await expect(getCatalogService(ctxNoUser as never, 'c1')).rejects.toBeInstanceOf(ForbiddenError);
  });
});

describe('catalog.service — read (authenticated)', () => {
  it('listCatalogsService returns catalogs when user present', async () => {
    vi.mocked(repo.findAllCatalogs).mockResolvedValue([fakeCatalog] as never);
    const result = await listCatalogsService(ctxWithUser);
    expect(result).toHaveLength(1);
  });

  it('getCatalogService throws NotFoundError when not found', async () => {
    vi.mocked(repo.findCatalogById).mockResolvedValue(null);
    await expect(getCatalogService(ctxWithUser, 'missing')).rejects.toBeInstanceOf(NotFoundError);
  });

  it('getCatalogService returns catalog when found', async () => {
    vi.mocked(repo.findCatalogById).mockResolvedValue(fakeCatalog as never);
    await expect(getCatalogService(ctxWithUser, 'c1')).resolves.toMatchObject({ id: 'c1' });
  });
});

describe('catalog.service — write (admin)', () => {
  it('createCatalogService throws ForbiddenError when admin denied', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(false);
    await expect(createCatalogService(ctxWithUser, { code: 'X' })).rejects.toBeInstanceOf(ForbiddenError);
  });

  it('createCatalogService throws ConflictError when code taken', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(repo.checkCatalogCodeExists).mockResolvedValue(true as never);
    await expect(createCatalogService(ctxWithUser, { code: 'COUNTRY' })).rejects.toBeInstanceOf(ConflictError);
  });

  it('createCatalogService creates catalog when permitted and unique', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(repo.checkCatalogCodeExists).mockResolvedValue(false as never);
    vi.mocked(repo.createCatalog).mockResolvedValue(fakeCatalog as never);
    await expect(createCatalogService(ctxWithUser, { code: 'COUNTRY' })).resolves.toMatchObject({ id: 'c1' });
  });

  it('updateCatalogService throws NotFoundError when not found', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(repo.findCatalogById).mockResolvedValue(null);
    await expect(updateCatalogService(ctxWithUser, 'missing', { name: 'X' })).rejects.toBeInstanceOf(NotFoundError);
  });

  it('deleteCatalogService throws NotFoundError when not found', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(repo.findCatalogById).mockResolvedValue(null);
    await expect(deleteCatalogService(ctxWithUser, 'missing')).rejects.toBeInstanceOf(NotFoundError);
  });

  it('deleteCatalogService soft-deletes when found', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(repo.findCatalogById).mockResolvedValue(fakeCatalog as never);
    vi.mocked(repo.softDeleteCatalog).mockResolvedValue(undefined);
    await expect(deleteCatalogService(ctxWithUser, 'c1')).resolves.toBeUndefined();
  });
});

describe('catalog.service — dependency', () => {
  it('addDependencyService throws BadRequestError for self-dependency', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    await expect(addDependencyService(ctxWithUser, 'c1', 'c1')).rejects.toBeInstanceOf(BadRequestError);
  });

  it('addDependencyService throws NotFoundError when child not found', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(repo.findCatalogById).mockResolvedValue(null);
    await expect(addDependencyService(ctxWithUser, 'child', 'parent')).rejects.toBeInstanceOf(NotFoundError);
  });

  it('addDependencyService succeeds when no cycle', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    const child = { ...fakeCatalog, id: 'child', dependsOn: [] };
    const parent = { ...fakeCatalog, id: 'parent', dependsOn: [] };
    vi.mocked(repo.findCatalogById)
      .mockResolvedValueOnce(child as never) // child lookup
      .mockResolvedValueOnce(parent as never) // parent lookup
      .mockResolvedValue(parent as never); // cycle check
    vi.mocked(repo.addCatalogDependency).mockResolvedValue(undefined);
    await expect(addDependencyService(ctxWithUser, 'child', 'parent')).resolves.toBeUndefined();
  });

  it('removeDependencyService requires admin', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(false);
    await expect(removeDependencyService(ctxWithUser, 'c1', 'p1')).rejects.toBeInstanceOf(ForbiddenError);
  });
});

describe('catalog.service — items', () => {
  it('listItemsService throws NotFoundError when catalog not found', async () => {
    vi.mocked(repo.findCatalogById).mockResolvedValue(null);
    await expect(listItemsService(ctxWithUser, 'missing', {})).rejects.toBeInstanceOf(NotFoundError);
  });

  it('createItemService throws ConflictError when item code taken', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(repo.findCatalogById).mockResolvedValue(fakeCatalog as never);
    vi.mocked(repo.checkItemCodeExists).mockResolvedValue(true as never);
    await expect(createItemService(ctxWithUser, 'c1', { code: 'MX' })).rejects.toBeInstanceOf(ConflictError);
  });

  it('updateItemService throws NotFoundError when item not found', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(repo.findItemById).mockResolvedValue(null);
    await expect(updateItemService(ctxWithUser, 'c1', 'missing', { label: 'X' })).rejects.toBeInstanceOf(NotFoundError);
  });

  it('deleteItemService throws NotFoundError when item not found', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(repo.findItemById).mockResolvedValue(null);
    await expect(deleteItemService(ctxWithUser, 'c1', 'missing')).rejects.toBeInstanceOf(NotFoundError);
  });

  it('deleteItemService soft-deletes when found', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(repo.findItemById).mockResolvedValue(fakeItem as never);
    vi.mocked(repo.softDeleteItem).mockResolvedValue(undefined);
    await expect(deleteItemService(ctxWithUser, 'c1', 'i1')).resolves.toBeUndefined();
  });
});
