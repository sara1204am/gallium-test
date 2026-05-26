// Runtime forms service tests (Phase 7a).
//
// The submit path moved to the hardened Form Engine submit.service, so this
// suite covers the runtime service's actual surface: list / get /
// listPublishedDefinitions (ACL `form:* read`) / listResponses (ACL
// `report:* read`).
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as acl from '../auth/acl';
import * as repo from '../repositories/form.repository';

vi.mock('../auth/acl', () => ({ enforce: vi.fn() }));

vi.mock('../repositories/form.repository', () => ({
  listActive: vi.fn(),
  listActiveWithFields: vi.fn(),
  findById: vi.fn(),
  listResponsesByForm: vi.fn(),
}));

import {
  list,
  get,
  listPublishedDefinitions,
  listResponses,
} from './form.service';
import { ForbiddenError, NotFoundError } from '../http/errors';

const ctx = {
  requestId: 'r1',
  ip: '127.0.0.1',
  prisma: {} as never,
  prismaReplica: null,
  redis: {} as never,
  qc: {} as never,
  logger: {
    info: vi.fn(),
    error: vi.fn(),
    child: () => ({ info: vi.fn() }),
  } as never,
  user: { id: 'u1', email: 'a@b.com', roles: ['admin'], officeIds: [] },
};

const ROLES = ['admin'];

const fakeForm = {
  id: 'f1',
  slug: 'intake',
  name: 'Intake',
  description: null,
  version: 1,
  status: 'active',
  fields: [{ name: 'firstName', type: 'text', required: true }],
} as never;

beforeEach(() => {
  vi.mocked(acl.enforce).mockReset();
  vi.mocked(repo.listActive).mockReset();
  vi.mocked(repo.listActiveWithFields).mockReset();
  vi.mocked(repo.findById).mockReset();
  vi.mocked(repo.listResponsesByForm).mockReset();
});

describe('form.service — list', () => {
  it('returns active forms (no ACL on list)', async () => {
    vi.mocked(repo.listActive).mockResolvedValue([fakeForm]);
    const result = await list(ctx);
    expect(result).toHaveLength(1);
    expect(result[0]!.slug).toBe('intake');
  });
});

describe('form.service — get', () => {
  it('throws NotFoundError when form not found', async () => {
    vi.mocked(repo.findById).mockResolvedValue(null);
    await expect(get(ctx, 'missing')).rejects.toBeInstanceOf(NotFoundError);
  });

  it('returns form with parsed fields when found', async () => {
    vi.mocked(repo.findById).mockResolvedValue(fakeForm);
    const result = await get(ctx, 'f1');
    expect(result.id).toBe('f1');
    expect(result.fields).toHaveLength(1);
  });
});

describe('form.service — listPublishedDefinitions', () => {
  it('throws ForbiddenError when ACL form:* read denied', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(false);
    await expect(
      listPublishedDefinitions(ctx, ROLES),
    ).rejects.toBeInstanceOf(ForbiddenError);
  });

  it('returns SerializedFormDefinition[] when permitted', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(repo.listActiveWithFields).mockResolvedValue([fakeForm]);
    const result = await listPublishedDefinitions(ctx, ROLES);
    expect(result).toHaveLength(1);
    expect(result[0]!.formId).toBe('f1');
    expect(result[0]!.version).toBe(1);
    expect(result[0]!.schema.code).toBe('intake');
    expect(result[0]!.schema.fields).toHaveLength(1);
  });
});

describe('form.service — listResponses', () => {
  it('throws ForbiddenError when ACL report:* read denied', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(false);
    await expect(
      listResponses(ctx, ROLES, 'f1', { limit: 10, offset: 0 }),
    ).rejects.toBeInstanceOf(ForbiddenError);
  });

  it('returns mapped responses when permitted', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(repo.listResponsesByForm).mockResolvedValue({
      items: [
        {
          id: 'resp1',
          userId: 'u1',
          values: { firstName: 'Ana' },
          submittedAt: new Date('2026-05-25T00:00:00Z'),
          status: 'submitted',
          user: { email: 'ana@x.com', firstName: 'Ana', lastName: 'Lopez' },
        },
      ],
      total: 1,
    } as never);
    const result = await listResponses(ctx, ROLES, 'f1', { limit: 10, offset: 0 });
    expect(result.total).toBe(1);
    expect(result.items[0]!.userName).toBe('Ana Lopez');
    expect(result.items[0]!.status).toBe('submitted');
    expect(result.items[0]!.values).toEqual({ firstName: 'Ana' });
  });
});
