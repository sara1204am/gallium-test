/**
 * Coverage-gap tests for marketplace.service.ts. The existing test covers
 * list/get/publish(skipAi)/export/import. This file fills assignListing (all
 * branches) and the publishListing AI signal + dedupe path.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { PrismaClient } from '@prisma/client';
import * as acl from '../auth/acl';
import * as llmClient from '../ai/client';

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

import { assignListing, publishListing } from './marketplace.service';
import { BadRequestError, ConflictError, ForbiddenError, NotFoundError } from '../http/errors';
import * as publishPrompt from '../ai/prompts/marketplace-publish';
import * as dedupePrompt from '../ai/prompts/marketplace-dedupe';

const mockComplete = vi.fn();

const prisma = {
  form_marketplace: { findMany: vi.fn(), findUnique: vi.fn(), create: vi.fn() },
  form_assignment: { findFirst: vi.fn(), create: vi.fn(), update: vi.fn() },
  form_definition: { findFirst: vi.fn() },
};

const ctx = {
  requestId: 'r1',
  ip: '127.0.0.1',
  prisma: prisma as unknown as PrismaClient,
  prismaReplica: {} as never,
  redis: {} as never,
  qc: {} as never,
  logger: { info: vi.fn(), error: vi.fn(), warn: vi.fn(), child: () => ({ info: vi.fn() }) } as unknown as { info: ReturnType<typeof vi.fn>; error: ReturnType<typeof vi.fn>; warn: ReturnType<typeof vi.fn> } & import('../http/context').RequestContext['logger'],
  user: { id: 'u1', email: 'a@b.com', roles: ['admin'], officeIds: ['o1'] },
};

beforeEach(() => {
  vi.mocked(acl.enforce).mockReset().mockResolvedValue(true);
  vi.mocked(llmClient.llm).mockReturnValue({ complete: mockComplete } as never);
  mockComplete.mockReset();
  Object.values(prisma).forEach((m) => { Object.values(m).forEach((fn) => { (fn as ReturnType<typeof vi.fn>).mockReset?.(); }); });
  vi.mocked(publishPrompt.responseSchema.safeParse).mockReset();
  vi.mocked(dedupePrompt.responseSchema.safeParse).mockReset();
});

// ─── assignListing ───────────────────────────────────────────────────────────────

describe('marketplace.service — assignListing', () => {
  const activeListing = { id: 'm1', publishedVersion: 3, status: 'active' };

  it('throws ForbiddenError when ACL denies update', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(false);
    await expect(
      assignListing(ctx, ['viewer'], 'm1', { scopeKind: 'global' }),
    ).rejects.toBeInstanceOf(ForbiddenError);
  });

  it('throws NotFoundError when the listing is missing', async () => {
    vi.mocked(prisma.form_marketplace.findUnique).mockResolvedValue(null as never);
    await expect(
      assignListing(ctx, ['admin'], 'm1', { scopeKind: 'global' }),
    ).rejects.toBeInstanceOf(NotFoundError);
  });

  it('throws ConflictError when the listing is not active', async () => {
    vi.mocked(prisma.form_marketplace.findUnique).mockResolvedValue({ ...activeListing, status: 'archived' } as never);
    await expect(
      assignListing(ctx, ['admin'], 'm1', { scopeKind: 'global' }),
    ).rejects.toBeInstanceOf(ConflictError);
  });

  it('rejects a pinnedVersion in the future', async () => {
    vi.mocked(prisma.form_marketplace.findUnique).mockResolvedValue(activeListing as never);
    await expect(
      assignListing(ctx, ['admin'], 'm1', { scopeKind: 'global', pinnedVersion: 99 }),
    ).rejects.toMatchObject({ constructor: BadRequestError, code: 'pinned_version_in_future' });
  });

  it('requires a scopeValue for a non-global scope', async () => {
    vi.mocked(prisma.form_marketplace.findUnique).mockResolvedValue(activeListing as never);
    await expect(
      assignListing(ctx, ['admin'], 'm1', { scopeKind: 'office' }),
    ).rejects.toMatchObject({ constructor: BadRequestError, code: 'scope_value_required' });
  });

  it('creates a new global assignment pinned to the published version', async () => {
    vi.mocked(prisma.form_marketplace.findUnique).mockResolvedValue(activeListing as never);
    vi.mocked(prisma.form_assignment.findFirst).mockResolvedValue(null as never);
    vi.mocked(prisma.form_assignment.create).mockResolvedValue({ id: 'a1' } as never);

    const res = await assignListing(ctx, ['admin'], 'm1', { scopeKind: 'global' });
    expect(res).toMatchObject({ id: 'a1' });
    expect(prisma.form_assignment.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ scopeKind: 'global', scopeValue: '', pinnedVersion: 3 }),
      }),
    );
  });

  it('updates an existing assignment instead of creating a duplicate', async () => {
    vi.mocked(prisma.form_marketplace.findUnique).mockResolvedValue(activeListing as never);
    vi.mocked(prisma.form_assignment.findFirst).mockResolvedValue({ id: 'existing' } as never);
    vi.mocked(prisma.form_assignment.update).mockResolvedValue({ id: 'existing', pinnedVersion: 2 } as never);

    const res = await assignListing(ctx, ['admin'], 'm1', { scopeKind: 'office', scopeValue: 'o1', pinnedVersion: 2 });
    expect(prisma.form_assignment.update).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 'existing' }, data: expect.objectContaining({ pinnedVersion: 2 }) }),
    );
    expect(prisma.form_assignment.create).not.toHaveBeenCalled();
    expect(res).toMatchObject({ id: 'existing' });
  });
});

// ─── publishListing — AI path ────────────────────────────────────────────────────

describe('marketplace.service — publishListing (AI path)', () => {
  const input = { formDefinitionId: 'fd1', skipAi: false };

  function primeForm() {
    vi.mocked(prisma.form_definition.findFirst).mockResolvedValue({
      id: 'fd1', slug: 'form', name: 'Form', version: 1,
      fields: [{ name: 'a', type: 'text' }],
    } as never);
    vi.mocked(prisma.form_marketplace.findUnique).mockResolvedValue(null as never);
    vi.mocked(prisma.form_marketplace.create).mockResolvedValue({ id: 'm1' } as never);
  }

  it('applies parsed AI signals and a dedupe match above threshold', async () => {
    primeForm();
    // publish signals call → dedupe call (catalogue non-empty)
    mockComplete
      .mockResolvedValueOnce({ text: '{}' })
      .mockResolvedValueOnce({ text: '{}' });
    vi.mocked(publishPrompt.responseSchema.safeParse).mockReturnValue({
      success: true,
      data: { tags: ['hr'], summary: 'AI summary', qualityScore: 0.8, gaps: ['g1'], workflowSignal: 2 },
    } as never);
    vi.mocked(prisma.form_marketplace.findMany).mockResolvedValue([
      { id: 'dup', title: 'Dup', tags: [], formDefinition: { fields: [] } },
    ] as never);
    vi.mocked(dedupePrompt.responseSchema.safeParse).mockReturnValue({
      success: true,
      data: { match: 'dup', overlap: 0.9 },
    } as never);

    await publishListing(ctx, ['admin'], input);

    const createArg = vi.mocked(prisma.form_marketplace.create).mock.calls[0]![0];
    expect(createArg.data).toMatchObject({
      tags: ['hr'],
      summary: 'AI summary',
      aiQualityScore: 0.8,
      aiGapsJson: ['g1'],
      aiDuplicateOf: 'dup',
      aiWorkflowJson: { signal: 2 },
    });
  });

  it('falls back to empty signals and no duplicate when AI JSON is invalid / overlap is low', async () => {
    primeForm();
    mockComplete.mockResolvedValueOnce({ text: 'not json' }).mockResolvedValueOnce({ text: 'not json' });
    vi.mocked(publishPrompt.responseSchema.safeParse).mockReturnValue({ success: false } as never);
    vi.mocked(prisma.form_marketplace.findMany).mockResolvedValue([
      { id: 'dup', title: 'Dup', tags: [], formDefinition: { fields: [] } },
    ] as never);
    vi.mocked(dedupePrompt.responseSchema.safeParse).mockReturnValue({
      success: true,
      data: { match: 'dup', overlap: 0.3 }, // below 0.7 threshold
    } as never);

    await publishListing(ctx, ['admin'], input);

    const createArg = vi.mocked(prisma.form_marketplace.create).mock.calls[0]![0];
    expect(createArg.data).toMatchObject({ tags: [], aiDuplicateOf: null, aiWorkflowJson: { signal: 0 } });
    expect(ctx.logger.warn).toHaveBeenCalled();
  });

  it('skips the dedupe call when the catalogue is empty', async () => {
    primeForm();
    mockComplete.mockResolvedValueOnce({ text: '{}' });
    vi.mocked(publishPrompt.responseSchema.safeParse).mockReturnValue({
      success: true,
      data: { tags: [], summary: '', qualityScore: null, gaps: [], workflowSignal: 0 },
    } as never);
    vi.mocked(prisma.form_marketplace.findMany).mockResolvedValue([] as never);

    await publishListing(ctx, ['admin'], input);
    // Only the publish-signals completion ran (no dedupe).
    expect(mockComplete).toHaveBeenCalledTimes(1);
  });
});
