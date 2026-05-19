import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { PrismaClient } from '@prisma/client';
import * as acl from '../auth/acl';
import * as llmClient from '../ai/client';
import * as standaloneAlertQueueModule from '../queues/standalone-alert.queue';

vi.mock('../auth/acl', () => ({ enforce: vi.fn() }));

vi.mock('../ai/client', () => ({
  llm: vi.fn(),
}));

vi.mock('../ai/prompts/standalone-form-from-description', () => ({
  systemPrompt: 'sys',
  userPrompt: vi.fn(() => 'usr'),
  responseSchema: {
    safeParse: vi.fn(),
  },
}));

vi.mock('../queues/standalone-alert.queue', () => ({
  standaloneAlertQueue: { add: vi.fn() },
}));

import {
  listStandalones,
  getStandalone,
  createFromDescription,
  addPlacement,
} from './standalone-forms.service';
import { BadRequestError, ForbiddenError, NotFoundError } from '../http/errors';
import * as descPrompt from '../ai/prompts/standalone-form-from-description';

const mockComplete = vi.fn();

const prisma = {
  form_standalone: { findMany: vi.fn(), findUnique: vi.fn(), update: vi.fn() },
  form_definition: { findUnique: vi.fn(), create: vi.fn(), update: vi.fn() },
  form_standalone_placement: { create: vi.fn(), delete: vi.fn(), findUnique: vi.fn() },
  form_standalone_token: { create: vi.fn(), findFirst: vi.fn(), update: vi.fn() },
  form_standalone_submission: { create: vi.fn() },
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
  vi.mocked(prisma.form_standalone.findMany).mockReset();
  vi.mocked(prisma.form_standalone.findUnique).mockReset();
  vi.mocked(prisma.form_standalone.update).mockReset();
  vi.mocked(prisma.form_definition.findUnique).mockReset();
  vi.mocked(prisma.$transaction as ReturnType<typeof vi.fn>).mockReset();
  vi.mocked(descPrompt.responseSchema.safeParse).mockReset();
});

// ─── listStandalones ──────────────────────────────────────────────────────────

describe('standalone-forms.service — listStandalones', () => {
  it('throws ForbiddenError when ACL denies read', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(false);
    await expect(listStandalones(ctx, ['viewer'])).rejects.toBeInstanceOf(ForbiddenError);
  });

  it('returns list from prisma when permitted', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    const rows = [{ id: 's1', name: 'Form 1' }];
    vi.mocked(prisma.form_standalone.findMany).mockResolvedValue(rows as never);

    const result = await listStandalones(ctx, ['admin']);

    expect(prisma.form_standalone.findMany).toHaveBeenCalledOnce();
    expect(result).toEqual(rows);
  });
});

// ─── getStandalone ────────────────────────────────────────────────────────────

describe('standalone-forms.service — getStandalone', () => {
  it('throws ForbiddenError when ACL denies read', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(false);
    await expect(getStandalone(ctx, ['viewer'], 's1')).rejects.toBeInstanceOf(ForbiddenError);
  });

  it('throws NotFoundError when standalone does not exist', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(prisma.form_standalone.findUnique).mockResolvedValue(null as never);

    await expect(getStandalone(ctx, ['admin'], 'missing')).rejects.toBeInstanceOf(NotFoundError);
  });

  it('returns standalone row when found', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    const row = { id: 's1', name: 'My Form', formDefinition: { id: 'fd1', slug: 'my-form', name: 'My Form', version: 1, fields: [] }, placements: [], accessTokens: [] };
    vi.mocked(prisma.form_standalone.findUnique).mockResolvedValue(row as never);

    const result = await getStandalone(ctx, ['admin'], 's1');

    expect(result).toMatchObject({ id: 's1' });
  });
});

// ─── createFromDescription ────────────────────────────────────────────────────

describe('standalone-forms.service — createFromDescription', () => {
  const createInput = {
    description: 'A contact form',
    activationKind: 'always' as const,
    activationValue: {},
    portalVisible: true,
    anonymousAllowed: false,
  };

  it('throws ForbiddenError when ACL denies form update', async () => {
    // First call (form update) → denied
    vi.mocked(acl.enforce).mockResolvedValueOnce(false);
    await expect(createFromDescription(ctx, ['viewer'], createInput)).rejects.toBeInstanceOf(ForbiddenError);
  });

  it('throws ForbiddenError when ACL denies ai read', async () => {
    // form update → allowed; ai read → denied
    vi.mocked(acl.enforce).mockResolvedValueOnce(true).mockResolvedValueOnce(false);
    await expect(createFromDescription(ctx, ['admin'], createInput)).rejects.toBeInstanceOf(ForbiddenError);
  });

  it('throws BadRequestError when LLM returns invalid JSON', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    mockComplete.mockResolvedValue({ text: 'not valid json at all', model: 'gpt', usage: { inputTokens: 0, outputTokens: 0 } });
    vi.mocked(descPrompt.responseSchema.safeParse).mockReturnValue({ success: false, error: new Error('invalid') } as never);

    await expect(createFromDescription(ctx, ['admin'], createInput)).rejects.toBeInstanceOf(BadRequestError);
  });

  it('creates form definition and standalone on valid LLM response', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    mockComplete.mockResolvedValue({
      text: '{"slug":"contact","name":"Contact","fields":[],"suggestedAlertRole":null}',
      model: 'gpt',
      usage: { inputTokens: 10, outputTokens: 20 },
    });
    vi.mocked(descPrompt.responseSchema.safeParse).mockReturnValue({
      success: true,
      data: { slug: 'contact', name: 'Contact', description: null, fields: [], suggestedAlertRole: null },
    } as never);

    // No existing slug
    vi.mocked(prisma.form_definition.findUnique).mockResolvedValue(null as never);

    const fakeResult = { standalone: { id: 's1' }, formDefinition: { id: 'fd1' } };
    vi.mocked(prisma.$transaction as ReturnType<typeof vi.fn>).mockImplementation(async (fn: (tx: unknown) => Promise<unknown>) => {
      const tx = {
        form_definition: { create: vi.fn().mockResolvedValue({ id: 'fd1' }) },
        form_standalone: { create: vi.fn().mockResolvedValue({ id: 's1' }) },
      };
      return fn(tx);
    });

    const result = await createFromDescription(ctx, ['admin'], createInput);
    expect(result).toMatchObject({ standalone: { id: 's1' }, formDefinition: { id: 'fd1' } });
  });
});

// ─── addPlacement ─────────────────────────────────────────────────────────────

describe('standalone-forms.service — addPlacement', () => {
  const placementInput = { kind: 'inline' as const, target: 'homepage', config: {} };

  it('throws ForbiddenError when ACL denies update', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(false);
    await expect(addPlacement(ctx, ['viewer'], 's1', placementInput)).rejects.toBeInstanceOf(ForbiddenError);
  });

  it('throws NotFoundError when standalone not found', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(prisma.form_standalone.findUnique).mockResolvedValue(null as never);

    await expect(addPlacement(ctx, ['admin'], 'missing', placementInput)).rejects.toBeInstanceOf(NotFoundError);
  });

  it('creates placement when standalone found', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(prisma.form_standalone.findUnique).mockResolvedValue({ id: 's1' } as never);
    const created = { id: 'p1', kind: 'portal', target: 'homepage', configJson: {} };
    // addPlacement uses ctx.prisma.form_placement.create — add it to the prisma mock
    (prisma as unknown as Record<string, unknown>).form_placement = { create: vi.fn().mockResolvedValue(created) };

    const result = await addPlacement(ctx, ['admin'], 's1', placementInput);
    expect(result).toMatchObject({ id: 'p1', kind: 'portal' });
  });
});
