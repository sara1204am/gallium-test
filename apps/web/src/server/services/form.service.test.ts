import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as acl from '../auth/acl';
import * as repo from '../repositories/form.repository';

vi.mock('../auth/acl', () => ({ enforce: vi.fn() }));

vi.mock('../repositories/form.repository', () => ({
  listActive: vi.fn(),
  findById: vi.fn(),
  createResponse: vi.fn(),
  listResponsesByForm: vi.fn(),
}));

// Mock buildResponseSchema to return a schema that validates values
vi.mock('@ga10/shared', () => ({
  buildResponseSchema: vi.fn(() => ({
    parse: vi.fn((v) => v),
  })),
}));

import * as shared from '@ga10/shared';
import {
  list,
  get,
  submit,
  listResponses,
} from './form.service';
import { ForbiddenError, NotFoundError, ValidationError } from '../http/errors';
import { z } from 'zod';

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

const ROLES = ['admin'];

const fakeForm = {
  id: 'f1',
  slug: 'intake',
  name: 'Intake',
  description: null,
  version: 1,
  status: 'published',
  fields: [],
} as never;

const fakeResponse = {
  id: 'resp1',
  formDefinitionId: 'f1',
  userId: 'u1',
  values: { name: 'Ana' },
  ip: null,
  submittedAt: new Date(),
};

beforeEach(() => {
  vi.mocked(acl.enforce).mockReset();
  vi.mocked(repo.listActive).mockReset();
  vi.mocked(repo.findById).mockReset();
  vi.mocked(repo.createResponse).mockReset();
  vi.mocked(repo.listResponsesByForm).mockReset();
  vi.mocked(shared.buildResponseSchema).mockReset();
  vi.mocked(shared.buildResponseSchema).mockReturnValue({ parse: vi.fn((v) => v) } as never);
});

describe('form.service — list', () => {
  it('returns active forms (no ACL on list)', async () => {
    vi.mocked(repo.listActive).mockResolvedValue([fakeForm]);
    const result = await list(ctx);
    expect(result).toHaveLength(1);
    expect(result[0]?.id).toBe('f1');
  });
});

describe('form.service — get', () => {
  it('throws NotFoundError when form not found', async () => {
    vi.mocked(repo.findById).mockResolvedValue(null);
    await expect(get(ctx, 'missing')).rejects.toBeInstanceOf(NotFoundError);
  });

  it('returns form when found', async () => {
    vi.mocked(repo.findById).mockResolvedValue(fakeForm);
    const result = await get(ctx, 'f1');
    expect(result.id).toBe('f1');
    expect(result.fields).toEqual([]);
  });
});

describe('form.service — submit', () => {
  it('throws NotFoundError when form not found', async () => {
    vi.mocked(repo.findById).mockResolvedValue(null);
    await expect(submit(ctx, 'u1', 'missing', {})).rejects.toBeInstanceOf(NotFoundError);
  });

  it('throws ValidationError when values fail schema validation', async () => {
    vi.mocked(repo.findById).mockResolvedValue(fakeForm);
    vi.mocked(shared.buildResponseSchema).mockReturnValue({
      parse: () => { throw new z.ZodError([]); },
    } as never);
    await expect(submit(ctx, 'u1', 'f1', { bad: 'data' })).rejects.toBeInstanceOf(ValidationError);
  });

  it('returns submission result on success', async () => {
    vi.mocked(repo.findById).mockResolvedValue(fakeForm);
    vi.mocked(shared.buildResponseSchema).mockReturnValue({ parse: vi.fn((v) => v) } as never);
    vi.mocked(repo.createResponse).mockResolvedValue(fakeResponse);
    const result = await submit(ctx, 'u1', 'f1', { name: 'Ana' });
    expect(result.id).toBe('resp1');
    expect(result.submittedAt).toBeDefined();
  });
});

describe('form.service — listResponses', () => {
  it('throws ForbiddenError when ACL read denied', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(false);
    await expect(listResponses(ctx, ROLES, 'f1', { limit: 10, offset: 0 })).rejects.toBeInstanceOf(ForbiddenError);
  });

  it('returns responses when permitted', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(repo.listResponsesByForm).mockResolvedValue({
      items: [{
        ...fakeResponse,
        user: { firstName: 'Ana', lastName: 'García', email: 'a@b.com' },
      }],
      total: 1,
    } as never);
    const result = await listResponses(ctx, ROLES, 'f1', { limit: 10, offset: 0 });
    expect(result.total).toBe(1);
    expect(result.items[0]?.userEmail).toBe('a@b.com');
    expect(result.items[0]?.userName).toBe('Ana García');
  });
});
