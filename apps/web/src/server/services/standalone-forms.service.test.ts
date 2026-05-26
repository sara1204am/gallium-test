import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { PrismaClient } from '@prisma/client';
import * as acl from '../auth/acl';

vi.mock('../auth/acl', () => ({ enforce: vi.fn() }));

vi.mock('../queues/standalone-alert.queue', () => ({
  standaloneAlertQueue: { add: vi.fn() },
}));

import {
  listStandalones,
  getStandalone,
  listPublishableForms,
  createStandalone,
  addPlacement,
} from './standalone-forms.service';
import { ForbiddenError, NotFoundError } from '../http/errors';

const prisma = {
  form_standalone: { findMany: vi.fn(), findUnique: vi.fn(), create: vi.fn() },
  form_definition: { findMany: vi.fn(), findUnique: vi.fn() },
  form_placement: { create: vi.fn() },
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
  vi.mocked(prisma.form_standalone.findMany).mockReset();
  vi.mocked(prisma.form_standalone.findUnique).mockReset();
  vi.mocked(prisma.form_standalone.create).mockReset();
  vi.mocked(prisma.form_definition.findMany).mockReset();
  vi.mocked(prisma.form_definition.findUnique).mockReset();
  vi.mocked(prisma.form_placement.create).mockReset();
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

// ─── listPublishableForms ─────────────────────────────────────────────────────

describe('standalone-forms.service — listPublishableForms', () => {
  it('throws ForbiddenError when ACL denies read', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(false);
    await expect(listPublishableForms(ctx, ['viewer'])).rejects.toBeInstanceOf(ForbiddenError);
  });

  it('returns published forms when permitted', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    const rows = [{ id: 'fd1', slug: 'f', name: 'F', version: 1 }];
    vi.mocked(prisma.form_definition.findMany).mockResolvedValue(rows as never);

    const result = await listPublishableForms(ctx, ['admin']);

    expect(prisma.form_definition.findMany).toHaveBeenCalledOnce();
    expect(result).toEqual(rows);
  });
});

// ─── createStandalone (from existing published form) ──────────────────────────

describe('standalone-forms.service — createStandalone', () => {
  const createInput = {
    formDefinitionId: 'fd1',
    activationKind: 'always' as const,
    activationValue: {},
    portalVisible: true,
    anonymousAllowed: false,
  };

  it('throws ForbiddenError when ACL denies update', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(false);
    await expect(createStandalone(ctx, ['viewer'], createInput)).rejects.toBeInstanceOf(ForbiddenError);
  });

  it('throws NotFoundError when the form is missing or not published', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(prisma.form_definition.findUnique).mockResolvedValue(null as never);
    await expect(createStandalone(ctx, ['admin'], createInput)).rejects.toBeInstanceOf(NotFoundError);

    vi.mocked(prisma.form_definition.findUnique).mockResolvedValue({
      id: 'fd1', name: 'F', description: null, status: 'draft', softDelete: false,
    } as never);
    await expect(createStandalone(ctx, ['admin'], createInput)).rejects.toBeInstanceOf(NotFoundError);
  });

  it('creates a standalone bound to the published form', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(prisma.form_definition.findUnique).mockResolvedValue({
      id: 'fd1', name: 'Contact', description: 'd', status: 'active', softDelete: false,
    } as never);
    vi.mocked(prisma.form_standalone.create).mockResolvedValue({ id: 's1', name: 'Contact' } as never);

    const result = await createStandalone(ctx, ['admin'], createInput);

    expect(prisma.form_standalone.create).toHaveBeenCalledOnce();
    expect(result).toMatchObject({ standalone: { id: 's1' } });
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
    const created = { id: 'p1', kind: 'inline', target: 'homepage', configJson: {} };
    vi.mocked(prisma.form_placement.create).mockResolvedValue(created as never);

    const result = await addPlacement(ctx, ['admin'], 's1', placementInput);
    expect(result).toMatchObject({ id: 'p1', kind: 'inline' });
  });
});
