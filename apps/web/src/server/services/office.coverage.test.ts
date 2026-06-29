// Coverage gap tests for office.service — targets getOfficeRelationsService,
// which the existing office.service.test.ts does not exercise.

import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as acl from '../auth/acl';
import * as repo from '../repositories/office.repository';

vi.mock('../auth/acl', () => ({ enforce: vi.fn() }));

vi.mock('../repositories/office.repository', () => ({
  findAllOffices: vi.fn(),
  findOfficeById: vi.fn(),
  listOffices: vi.fn(),
  checkCodeExists: vi.fn(),
  createOffice: vi.fn(),
  updateOffice: vi.fn(),
  softDeleteOffice: vi.fn(),
  getAncestorIds: vi.fn(),
  findTrashedOffices: vi.fn(),
  findOfficeByIdIncludingDeleted: vi.fn(),
  restoreOffice: vi.fn(),
}));

import { getOfficeRelationsService } from './office.service';
import { ForbiddenError } from '../http/errors';

const benFindMany = vi.fn();
const contactFindMany = vi.fn();
const dmsFindMany = vi.fn();
const userOfficeFindMany = vi.fn();

const prisma = {
  beneficiary: { findMany: benFindMany },
  address_book: { findMany: contactFindMany },
  dms: { findMany: dmsFindMany },
  user_office: { findMany: userOfficeFindMany },
};

const ctx = {
  requestId: 'r1',
  ip: '127.0.0.1',
  prisma: prisma as never,
  prismaReplica: null,
  redis: {} as never,
  qc: {} as never,
  logger: { info: vi.fn(), error: vi.fn(), child: () => ({ info: vi.fn() }) } as never,
  user: { id: 'u1', email: 'a@b.com', roles: ['admin'], officeIds: ['o1'] },
};

beforeEach(() => {
  vi.mocked(acl.enforce).mockReset();
  benFindMany.mockReset();
  contactFindMany.mockReset();
  dmsFindMany.mockReset();
  userOfficeFindMany.mockReset();
});

describe('office.service — getOfficeRelationsService', () => {
  it('throws ForbiddenError when no user', async () => {
    await expect(
      getOfficeRelationsService({ ...ctx, user: undefined }, 'o1', 'users', { limit: 10 }),
    ).rejects.toBeInstanceOf(ForbiddenError);
  });

  it('throws ForbiddenError (office_read_denied) when scoped user lacks the office', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(false);
    await expect(
      getOfficeRelationsService(ctx, 'other-office', 'users', { limit: 10 }),
    ).rejects.toBeInstanceOf(ForbiddenError);
  });

  it('throws ForbiddenError (relation_read_denied) when the entity read perm is denied', async () => {
    // office:* read ok, but the per-entity read perm fails → relation_read_denied.
    vi.mocked(acl.enforce).mockImplementation((_roles, resource) =>
      Promise.resolve(resource === 'office:*'),
    );
    await expect(
      getOfficeRelationsService(ctx, 'o1', 'beneficiaries', { limit: 10 }),
    ).rejects.toMatchObject({ constructor: ForbiddenError, code: 'relation_read_denied' });
  });

  it('maps beneficiaries and paginates with a next cursor', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    // limit 1, return 2 rows (sentinel) → hasMore true, nextCursor = first row id.
    benFindMany.mockResolvedValue([
      { id: 'b1', firstName: 'Ana', lastName: 'Ruiz', email: 'ana@x.org', status: 'active' },
      { id: 'b2', firstName: 'Bo', lastName: 'Li', email: null, status: 'inactive' },
    ]);
    const res = await getOfficeRelationsService(ctx, 'o1', 'beneficiaries', { limit: 1 });
    expect(res.rows).toHaveLength(1);
    expect(res.rows[0]).toMatchObject({ id: 'b1', primary: 'Ana Ruiz', secondary: 'ana@x.org' });
    expect(res.nextCursor).toBe('b1');
  });

  it('maps contacts (no next page when under the limit)', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    contactFindMany.mockResolvedValue([
      { id: 'c1', firstName: 'Cy', lastName: 'Org', email: null, organization: 'ACME' },
    ]);
    const res = await getOfficeRelationsService(ctx, 'o1', 'contacts', { limit: 10 });
    expect(res.rows[0]).toMatchObject({ id: 'c1', primary: 'Cy Org', tertiary: 'ACME' });
    expect(res.nextCursor).toBeNull();
  });

  it('maps documents with an ISO createdAt', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    const createdAt = new Date('2026-01-02T03:04:05Z');
    dmsFindMany.mockResolvedValue([{ id: 'd1', name: 'Doc', categoryCt: 'cat', createdAt }]);
    const res = await getOfficeRelationsService(ctx, 'o1', 'documents', { limit: 10 });
    expect(res.rows[0]).toMatchObject({ id: 'd1', primary: 'Doc', tertiary: createdAt.toISOString() });
  });

  it('maps users via the user_office join, flattening roles', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    userOfficeFindMany.mockResolvedValue([
      {
        id: 'uo1',
        user: {
          id: 'usr1',
          firstName: 'Sam',
          lastName: 'Lee',
          email: 'sam@x.org',
          roleMapping: [{ role: { name: 'Editor' } }, { role: { name: 'Viewer' } }],
        },
      },
    ]);
    const res = await getOfficeRelationsService(ctx, 'o1', 'users', { limit: 10 });
    expect(res.rows[0]).toMatchObject({ id: 'usr1', primary: 'Sam Lee', tertiary: 'Editor, Viewer' });
  });
});
