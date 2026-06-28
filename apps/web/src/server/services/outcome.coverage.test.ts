// Coverage gap tests for outcome.service — targets the indicator/scale/binding
// CRUD the existing outcome.service.test.ts does not exercise. Matches that
// file's harness: real repository functions over a fake PrismaClient.

import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { PrismaClient } from '@prisma/client';

vi.mock('../auth/acl', () => ({ enforce: vi.fn() }));
vi.mock('../auth/office-scope', () => ({ resolveOfficeScope: vi.fn() }));
vi.mock('./beneficiary-access', () => ({
  assertBeneficiaryAccess: vi.fn().mockResolvedValue({ id: 'b1', officeId: 'o1' }),
}));

import * as acl from '../auth/acl';
import {
  getIndicatorService,
  updateIndicatorService,
  deleteIndicatorService,
  listScalesService,
  getScaleService,
  createScaleOptionService,
  updateScaleOptionService,
  deleteScaleOptionService,
  listBindingsService,
  getBindingService,
  createBindingService,
  updateBindingService,
  deleteBindingService,
} from './outcome.service';
import { ConflictError, ForbiddenError, NotFoundError } from '../http/errors';

interface PrismaOverrides {
  indicatorFindFirst?: unknown;
  scaleFindFirst?: unknown;
  scaleOptionFindFirst?: unknown;
  scaleOptionExists?: unknown;
  bindingFindFirst?: unknown;
}

function makePrisma(o: PrismaOverrides = {}) {
  return {
    indicator: {
      findFirst: vi.fn().mockResolvedValue(o.indicatorFindFirst ?? null),
      update: vi.fn().mockResolvedValue({ id: 'ind1' }),
    },
    measurement_scale: {
      findMany: vi.fn().mockResolvedValue([{ id: 'sc1', code: 'likert_5' }]),
      findFirst: vi.fn().mockResolvedValue(o.scaleFindFirst ?? null),
    },
    scale_option: {
      findFirst: vi
        .fn()
        // createScaleOptionService calls checkScaleOptionCodeExists (findFirst {select:{id}})
        // update/delete call findScaleOptionById (findFirst). We disambiguate by select.
        .mockImplementation((args: { select?: { id?: boolean } }) =>
          Promise.resolve(args?.select?.id ? (o.scaleOptionExists ?? null) : (o.scaleOptionFindFirst ?? null)),
        ),
      create: vi.fn().mockResolvedValue({ id: 'opt1' }),
      update: vi.fn().mockResolvedValue({ id: 'opt1' }),
    },
    indicator_field_binding: {
      findMany: vi.fn().mockResolvedValue([]),
      count: vi.fn().mockResolvedValue(0),
      findFirst: vi.fn().mockResolvedValue(o.bindingFindFirst ?? null),
      create: vi.fn().mockResolvedValue({ id: 'bnd1' }),
      update: vi.fn().mockResolvedValue({ id: 'bnd1' }),
    },
  } as unknown as PrismaClient;
}

function makeCtx(prisma: PrismaClient, withUser = true) {
  return {
    requestId: 'test',
    ip: '127.0.0.1',
    prismaReplica: null,
    redis: {} as never,
    qc: {} as never,
    logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } as never,
    user: withUser ? { id: 'u1', email: 'e@e.com', roles: ['editor'], officeIds: ['o1'] } : undefined,
    prisma,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(acl.enforce).mockResolvedValue(true);
});

describe('outcome.service — auth guards', () => {
  it('read services 403 when there is no user', async () => {
    const ctx = makeCtx(makePrisma(), false);
    await expect(listScalesService(ctx)).rejects.toBeInstanceOf(ForbiddenError);
  });

  it('read services 403 when enforce denies', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(false);
    const ctx = makeCtx(makePrisma());
    await expect(getIndicatorService(ctx, 'ind1')).rejects.toBeInstanceOf(ForbiddenError);
  });

  it('write services 403 when enforce denies', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(false);
    const ctx = makeCtx(makePrisma());
    await expect(deleteBindingService(ctx, 'b1')).rejects.toBeInstanceOf(ForbiddenError);
  });
});

describe('outcome.service — indicator read/update/delete', () => {
  it('getIndicatorService 404s when missing', async () => {
    const ctx = makeCtx(makePrisma({ indicatorFindFirst: null }));
    await expect(getIndicatorService(ctx, 'missing')).rejects.toBeInstanceOf(NotFoundError);
  });

  it('getIndicatorService returns the row when found', async () => {
    const ctx = makeCtx(makePrisma({ indicatorFindFirst: { id: 'ind1', code: 'x' } }));
    await expect(getIndicatorService(ctx, 'ind1')).resolves.toMatchObject({ id: 'ind1' });
  });

  it('updateIndicatorService 404s when missing', async () => {
    const ctx = makeCtx(makePrisma({ indicatorFindFirst: null }));
    await expect(updateIndicatorService(ctx, 'missing', { name: 'X' })).rejects.toBeInstanceOf(NotFoundError);
  });

  it('updateIndicatorService updates when found', async () => {
    const ctx = makeCtx(makePrisma({ indicatorFindFirst: { id: 'ind1' } }));
    await expect(updateIndicatorService(ctx, 'ind1', { name: 'X' })).resolves.toMatchObject({ id: 'ind1' });
  });

  it('deleteIndicatorService 404s when missing', async () => {
    const ctx = makeCtx(makePrisma({ indicatorFindFirst: null }));
    await expect(deleteIndicatorService(ctx, 'missing')).rejects.toBeInstanceOf(NotFoundError);
  });

  it('deleteIndicatorService soft-deletes when found', async () => {
    const ctx = makeCtx(makePrisma({ indicatorFindFirst: { id: 'ind1' } }));
    await expect(deleteIndicatorService(ctx, 'ind1')).resolves.toMatchObject({ id: 'ind1' });
  });
});

describe('outcome.service — scales', () => {
  it('listScalesService returns the catalogue', async () => {
    const ctx = makeCtx(makePrisma());
    await expect(listScalesService(ctx)).resolves.toEqual([{ id: 'sc1', code: 'likert_5' }]);
  });

  it('getScaleService 404s when missing', async () => {
    const ctx = makeCtx(makePrisma({ scaleFindFirst: null }));
    await expect(getScaleService(ctx, 'missing')).rejects.toBeInstanceOf(NotFoundError);
  });

  it('getScaleService returns the scale when found', async () => {
    const ctx = makeCtx(makePrisma({ scaleFindFirst: { id: 'sc1', options: [] } }));
    await expect(getScaleService(ctx, 'sc1')).resolves.toMatchObject({ id: 'sc1' });
  });
});

describe('outcome.service — scale options', () => {
  const input = { code: 'na', label: 'N/A', sortOrder: 1, isNA: false };

  it('createScaleOptionService 404s when scale missing', async () => {
    const ctx = makeCtx(makePrisma({ scaleFindFirst: null }));
    await expect(createScaleOptionService(ctx, 'sc1', input)).rejects.toBeInstanceOf(NotFoundError);
  });

  it('createScaleOptionService conflicts on a duplicate code', async () => {
    const ctx = makeCtx(makePrisma({ scaleFindFirst: { id: 'sc1' }, scaleOptionExists: { id: 'dup' } }));
    await expect(createScaleOptionService(ctx, 'sc1', input)).rejects.toBeInstanceOf(ConflictError);
  });

  it('createScaleOptionService creates when scale exists and code is free', async () => {
    const ctx = makeCtx(makePrisma({ scaleFindFirst: { id: 'sc1' }, scaleOptionExists: null }));
    await expect(createScaleOptionService(ctx, 'sc1', input)).resolves.toMatchObject({ id: 'opt1' });
  });

  it('updateScaleOptionService 404s when the option belongs to another scale', async () => {
    const ctx = makeCtx(makePrisma({ scaleOptionFindFirst: { id: 'opt1', scaleId: 'other' } }));
    await expect(
      updateScaleOptionService(ctx, 'sc1', 'opt1', { label: 'x' }),
    ).rejects.toBeInstanceOf(NotFoundError);
  });

  it('updateScaleOptionService updates when the option matches the scale', async () => {
    const ctx = makeCtx(makePrisma({ scaleOptionFindFirst: { id: 'opt1', scaleId: 'sc1' } }));
    await expect(
      updateScaleOptionService(ctx, 'sc1', 'opt1', { label: 'x' }),
    ).resolves.toMatchObject({ id: 'opt1' });
  });

  it('deleteScaleOptionService 404s when not found', async () => {
    const ctx = makeCtx(makePrisma({ scaleOptionFindFirst: null }));
    await expect(deleteScaleOptionService(ctx, 'sc1', 'opt1')).rejects.toBeInstanceOf(NotFoundError);
  });

  it('deleteScaleOptionService soft-deletes a matching option', async () => {
    const ctx = makeCtx(makePrisma({ scaleOptionFindFirst: { id: 'opt1', scaleId: 'sc1' } }));
    await expect(deleteScaleOptionService(ctx, 'sc1', 'opt1')).resolves.toMatchObject({ id: 'opt1' });
  });
});

describe('outcome.service — bindings', () => {
  it('listBindingsService returns a page', async () => {
    const ctx = makeCtx(makePrisma());
    await expect(listBindingsService(ctx, { limit: 50 })).resolves.toMatchObject({ rows: [], total: 0 });
  });

  it('getBindingService 404s when missing', async () => {
    const ctx = makeCtx(makePrisma({ bindingFindFirst: null }));
    await expect(getBindingService(ctx, 'missing')).rejects.toBeInstanceOf(NotFoundError);
  });

  it('getBindingService returns the binding when found', async () => {
    const ctx = makeCtx(makePrisma({ bindingFindFirst: { id: 'bnd1' } }));
    await expect(getBindingService(ctx, 'bnd1')).resolves.toMatchObject({ id: 'bnd1' });
  });

  it('createBindingService creates', async () => {
    const ctx = makeCtx(makePrisma());
    await expect(
      createBindingService(ctx, {
        formDefinitionId: 'fd1',
        fieldName: 'q1',
        indicatorId: 'ind1',
        scaleId: 'sc1',
      } as never),
    ).resolves.toMatchObject({ id: 'bnd1' });
  });

  it('updateBindingService 404s when missing', async () => {
    const ctx = makeCtx(makePrisma({ bindingFindFirst: null }));
    await expect(updateBindingService(ctx, 'missing', {} as never)).rejects.toBeInstanceOf(NotFoundError);
  });

  it('updateBindingService updates when found', async () => {
    const ctx = makeCtx(makePrisma({ bindingFindFirst: { id: 'bnd1' } }));
    await expect(updateBindingService(ctx, 'bnd1', {} as never)).resolves.toMatchObject({ id: 'bnd1' });
  });

  it('deleteBindingService 404s when missing', async () => {
    const ctx = makeCtx(makePrisma({ bindingFindFirst: null }));
    await expect(deleteBindingService(ctx, 'missing')).rejects.toBeInstanceOf(NotFoundError);
  });

  it('deleteBindingService soft-deletes when found', async () => {
    const ctx = makeCtx(makePrisma({ bindingFindFirst: { id: 'bnd1' } }));
    await expect(deleteBindingService(ctx, 'bnd1')).resolves.toMatchObject({ id: 'bnd1' });
  });
});
