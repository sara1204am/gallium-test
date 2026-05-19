import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { PrismaClient } from '@prisma/client';
import * as acl from '../auth/acl';
import * as llmClient from '../ai/client';

vi.mock('../auth/acl', () => ({ enforce: vi.fn() }));

vi.mock('../ai/client', () => ({
  llm: vi.fn(),
}));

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

import {
  listMarketplace,
  getListing,
  publishListing,
  exportListing,
  importListing,
} from './marketplace.service';
import { BadRequestError, ConflictError, ForbiddenError, NotFoundError } from '../http/errors';
import * as publishPrompt from '../ai/prompts/marketplace-publish';

const mockComplete = vi.fn();

const prisma = {
  form_marketplace: { findMany: vi.fn(), findUnique: vi.fn(), findFirst: vi.fn(), create: vi.fn(), update: vi.fn() },
  form_marketplace_assignment: { create: vi.fn(), findUnique: vi.fn(), delete: vi.fn() },
  form_definition: { findFirst: vi.fn(), findUnique: vi.fn(), create: vi.fn(), update: vi.fn() },
  $transaction: vi.fn(),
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

beforeEach(() => {
  vi.mocked(acl.enforce).mockReset();
  vi.mocked(llmClient.llm).mockReturnValue({ complete: mockComplete } as never);
  mockComplete.mockReset();
  vi.mocked(prisma.form_marketplace.findMany).mockReset();
  vi.mocked(prisma.form_marketplace.findUnique).mockReset();
  vi.mocked(prisma.form_marketplace.findFirst as ReturnType<typeof vi.fn>).mockReset();
  vi.mocked(prisma.form_marketplace.create).mockReset();
  vi.mocked(prisma.form_definition.findFirst).mockReset();
  vi.mocked(prisma.form_definition.findUnique).mockReset();
  vi.mocked(prisma.form_definition.create).mockReset();
  vi.mocked(prisma.$transaction as ReturnType<typeof vi.fn>).mockReset();
  vi.mocked(publishPrompt.responseSchema.safeParse).mockReset();
});

// ─── listMarketplace ──────────────────────────────────────────────────────────

describe('marketplace.service — listMarketplace', () => {
  it('throws ForbiddenError when ACL denies read', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(false);
    await expect(listMarketplace(ctx, ['viewer'], { take: 20 })).rejects.toBeInstanceOf(ForbiddenError);
  });

  it('returns listings from prisma when permitted', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    const rows = [{ id: 'm1', title: 'My Form', tags: [] }];
    vi.mocked(prisma.form_marketplace.findMany).mockResolvedValue(rows as never);

    const result = await listMarketplace(ctx, ['admin'], { take: 20 });

    expect(prisma.form_marketplace.findMany).toHaveBeenCalledOnce();
    expect(result).toEqual(rows);
  });
});

// ─── getListing ───────────────────────────────────────────────────────────────

describe('marketplace.service — getListing', () => {
  it('throws ForbiddenError when ACL denies read', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(false);
    await expect(getListing(ctx, ['viewer'], 'm1')).rejects.toBeInstanceOf(ForbiddenError);
  });

  it('throws NotFoundError when listing does not exist', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(prisma.form_marketplace.findUnique).mockResolvedValue(null as never);

    await expect(getListing(ctx, ['admin'], 'missing')).rejects.toBeInstanceOf(NotFoundError);
  });

  it('returns listing with upgradeAvailable flag when found', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    const listing = {
      id: 'm1',
      title: 'Form',
      publishedVersion: 3,
      assignments: [{ id: 'a1', pinnedVersion: 2 }],
      formDefinition: { id: 'fd1', slug: 'form', name: 'Form', version: 3, fields: [], description: null },
      duplicateOf: null,
    };
    vi.mocked(prisma.form_marketplace.findUnique).mockResolvedValue(listing as never);

    const result = await getListing(ctx, ['admin'], 'm1');

    expect(result).toMatchObject({ id: 'm1', upgradeAvailable: true });
  });

  it('sets upgradeAvailable false when all assignments are on current version', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    const listing = {
      id: 'm2',
      title: 'Form',
      publishedVersion: 2,
      assignments: [{ id: 'a1', pinnedVersion: 2 }],
      formDefinition: { id: 'fd1', slug: 'form', name: 'Form', version: 2, fields: [], description: null },
      duplicateOf: null,
    };
    vi.mocked(prisma.form_marketplace.findUnique).mockResolvedValue(listing as never);

    const result = await getListing(ctx, ['admin'], 'm2');

    expect(result.upgradeAvailable).toBe(false);
  });
});

// ─── publishListing ───────────────────────────────────────────────────────────

describe('marketplace.service — publishListing', () => {
  const publishInput = {
    formDefinitionId: 'fd1',
    skipAi: true,
    title: 'My Listing',
    summary: 'Summary',
  };

  it('throws ForbiddenError when ACL denies update', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(false);
    await expect(publishListing(ctx, ['viewer'], publishInput)).rejects.toBeInstanceOf(ForbiddenError);
  });

  it('throws NotFoundError when form definition not found', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(prisma.form_definition.findFirst).mockResolvedValue(null as never);

    await expect(publishListing(ctx, ['admin'], publishInput)).rejects.toBeInstanceOf(NotFoundError);
  });

  it('throws ConflictError when listing for this version already exists', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(prisma.form_definition.findFirst).mockResolvedValue({
      id: 'fd1', slug: 'form', name: 'Form', version: 1, fields: [],
    } as never);
    vi.mocked(prisma.form_marketplace.findUnique).mockResolvedValue({ id: 'existing' } as never);

    await expect(publishListing(ctx, ['admin'], publishInput)).rejects.toBeInstanceOf(ConflictError);
  });

  it('creates marketplace listing when skipAi is true', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(prisma.form_definition.findFirst).mockResolvedValue({
      id: 'fd1', slug: 'form', name: 'Form', version: 1, fields: [],
    } as never);
    vi.mocked(prisma.form_marketplace.findUnique).mockResolvedValue(null as never);
    const created = { id: 'm1', title: 'My Listing' };
    vi.mocked(prisma.form_marketplace.create).mockResolvedValue(created as never);

    const result = await publishListing(ctx, ['admin'], publishInput);

    expect(prisma.form_marketplace.create).toHaveBeenCalledOnce();
    expect(result).toMatchObject({ id: 'm1' });
  });
});

// ─── exportListing ────────────────────────────────────────────────────────────

describe('marketplace.service — exportListing', () => {
  it('throws ForbiddenError when ACL denies read', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(false);
    await expect(exportListing(ctx, ['viewer'], 'm1')).rejects.toBeInstanceOf(ForbiddenError);
  });

  it('throws NotFoundError when listing not found', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(prisma.form_marketplace.findUnique).mockResolvedValue(null as never);

    await expect(exportListing(ctx, ['admin'], 'missing')).rejects.toBeInstanceOf(NotFoundError);
  });

  it('returns payload with schemaVersion when found', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    const listing = {
      id: 'm1',
      title: 'Test Form',
      summary: 'A test',
      tags: ['hr'],
      aiQualityScore: 0.9,
      aiGapsJson: [],
      aiWorkflowJson: { signal: 1 },
      aiDuplicateOf: null,
      formDefinition: {
        slug: 'test-form',
        name: 'Test Form',
        description: 'desc',
        version: 1,
        fields: [{ name: 'f1', type: 'text' }],
        fieldConfigs: [],
      },
    };
    vi.mocked(prisma.form_marketplace.findUnique).mockResolvedValue(listing as never);

    const result = await exportListing(ctx, ['admin'], 'm1');

    expect(result).toMatchObject({ schemaVersion: 1, form: { slug: 'test-form' } });
    expect(result.fieldConfigs).toHaveLength(0);
  });
});

// ─── importListing ────────────────────────────────────────────────────────────

describe('marketplace.service — importListing', () => {
  const validPayload = {
    schemaVersion: 1 as const,
    listing: { title: 'Imported', tags: ['hr'] },
    form: { slug: 'my-form', name: 'My Form', description: null, version: 1, fields: [] },
    fieldConfigs: [],
  };

  it('throws ForbiddenError when ACL denies update', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(false);
    await expect(importListing(ctx, ['viewer'], { payload: validPayload, forceNewSlug: false })).rejects.toBeInstanceOf(ForbiddenError);
  });

  it('throws ConflictError when slug is taken and forceNewSlug is false', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(prisma.form_definition.findUnique).mockResolvedValue({ id: 'existing' } as never);

    await expect(
      importListing(ctx, ['admin'], { payload: validPayload, forceNewSlug: false }),
    ).rejects.toBeInstanceOf(ConflictError);
  });

  it('creates form and listing when slug is free', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(prisma.form_definition.findUnique).mockResolvedValue(null as never);

    const fakeForm = { id: 'fd-new', slug: 'my-form', name: 'My Form', version: 1 };
    const fakeListing = { id: 'm-new', title: 'Imported' };
    vi.mocked(prisma.$transaction as ReturnType<typeof vi.fn>).mockImplementation(async (fn: (tx: unknown) => Promise<unknown>) => {
      const tx = {
        form_definition: { create: vi.fn().mockResolvedValue(fakeForm) },
        form_field_config: { create: vi.fn() },
        form_marketplace: { create: vi.fn().mockResolvedValue(fakeListing) },
      };
      return fn(tx);
    });

    const result = await importListing(ctx, ['admin'], { payload: validPayload, forceNewSlug: false });
    expect(result).toMatchObject({ form: { id: 'fd-new' }, listing: { id: 'm-new' } });
  });

  it('generates a new slug when forceNewSlug is true and slug is taken', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(prisma.form_definition.findUnique).mockResolvedValue({ id: 'existing' } as never);

    const fakeForm = { id: 'fd-new', slug: 'my-form-imported-xyz', name: 'My Form', version: 1 };
    const fakeListing = { id: 'm-new', title: 'Imported' };
    vi.mocked(prisma.$transaction as ReturnType<typeof vi.fn>).mockImplementation(async (fn: (tx: unknown) => Promise<unknown>) => {
      const tx = {
        form_definition: { create: vi.fn().mockResolvedValue(fakeForm) },
        form_field_config: { create: vi.fn() },
        form_marketplace: { create: vi.fn().mockResolvedValue(fakeListing) },
      };
      return fn(tx);
    });

    const result = await importListing(ctx, ['admin'], { payload: validPayload, forceNewSlug: true });
    expect(result).toMatchObject({ form: { id: 'fd-new' } });
  });
});
