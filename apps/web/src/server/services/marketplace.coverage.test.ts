// Coverage gap tests for marketplace.service — targets assignListing, which the
// existing marketplace.service.test.ts does not exercise.

import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { PrismaClient } from '@prisma/client';
import * as acl from '../auth/acl';

vi.mock('../auth/acl', () => ({ enforce: vi.fn() }));
vi.mock('../ai/client', () => ({ llm: vi.fn() }));
vi.mock('../ai/prompts/marketplace-publish', () => ({
  systemPrompt: 'sys',
  userPrompt: vi.fn(() => 'usr'),
  responseSchema: { safeParse: vi.fn() },
}));
vi.mock('../ai/prompts/marketplace-dedupe', () => ({
  systemPrompt: 'sys',
  userPrompt: vi.fn(() => 'usr'),
  responseSchema: { safeParse: vi.fn() },
}));

import { assignListing } from './marketplace.service';
import { BadRequestError, ConflictError, ForbiddenError, NotFoundError } from '../http/errors';

const prisma = {
  form_marketplace: { findUnique: vi.fn() },
  form_assignment: { findFirst: vi.fn(), create: vi.fn(), update: vi.fn() },
};

const ctx = {
  requestId: 'r1',
  ip: '127.0.0.1',
  prisma: prisma as unknown as PrismaClient,
  prismaReplica: {} as never,
  redis: {} as never,
  qc: {} as never,
  logger: { info: vi.fn(), error: vi.fn(), warn: vi.fn(), child: () => ({ info: vi.fn() }) } as never,
  user: { id: 'u1', email: 'a@b.com', roles: ['admin'], officeIds: ['o1'] },
};

const activeListing = { id: 'm1', publishedVersion: 3, status: 'active' };

beforeEach(() => {
  vi.mocked(acl.enforce).mockReset();
  prisma.form_marketplace.findUnique.mockReset();
  prisma.form_assignment.findFirst.mockReset();
  prisma.form_assignment.create.mockReset();
  prisma.form_assignment.update.mockReset();
});

describe('marketplace.service — assignListing', () => {
  it('throws ForbiddenError when ACL denies update', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(false);
    await expect(
      assignListing(ctx, ['viewer'], 'm1', { scopeKind: 'global' }),
    ).rejects.toBeInstanceOf(ForbiddenError);
  });

  it('throws NotFoundError when listing missing', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    prisma.form_marketplace.findUnique.mockResolvedValue(null);
    await expect(
      assignListing(ctx, ['admin'], 'missing', { scopeKind: 'global' }),
    ).rejects.toBeInstanceOf(NotFoundError);
  });

  it('throws ConflictError when listing inactive', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    prisma.form_marketplace.findUnique.mockResolvedValue({ ...activeListing, status: 'archived' });
    await expect(
      assignListing(ctx, ['admin'], 'm1', { scopeKind: 'global' }),
    ).rejects.toBeInstanceOf(ConflictError);
  });

  it('throws BadRequestError when pinned version is in the future', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    prisma.form_marketplace.findUnique.mockResolvedValue(activeListing);
    await expect(
      assignListing(ctx, ['admin'], 'm1', { scopeKind: 'global', pinnedVersion: 99 }),
    ).rejects.toBeInstanceOf(BadRequestError);
  });

  it('throws BadRequestError when a non-global scope omits a scope value', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    prisma.form_marketplace.findUnique.mockResolvedValue(activeListing);
    await expect(
      assignListing(ctx, ['admin'], 'm1', { scopeKind: 'office' }),
    ).rejects.toBeInstanceOf(BadRequestError);
  });

  it('creates a new assignment when none exists', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    prisma.form_marketplace.findUnique.mockResolvedValue(activeListing);
    prisma.form_assignment.findFirst.mockResolvedValue(null);
    prisma.form_assignment.create.mockResolvedValue({ id: 'a-new' });
    const result = await assignListing(ctx, ['admin'], 'm1', { scopeKind: 'global' });
    expect(prisma.form_assignment.create).toHaveBeenCalledOnce();
    expect(result).toMatchObject({ id: 'a-new' });
  });

  it('updates the existing assignment when one already exists (re-pin)', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    prisma.form_marketplace.findUnique.mockResolvedValue(activeListing);
    prisma.form_assignment.findFirst.mockResolvedValue({ id: 'a-old' });
    prisma.form_assignment.update.mockResolvedValue({ id: 'a-old', pinnedVersion: 2 });
    const result = await assignListing(ctx, ['admin'], 'm1', {
      scopeKind: 'office',
      scopeValue: 'o9',
      pinnedVersion: 2,
    });
    expect(prisma.form_assignment.update).toHaveBeenCalledOnce();
    expect(prisma.form_assignment.create).not.toHaveBeenCalled();
    expect(result).toMatchObject({ id: 'a-old' });
  });
});
