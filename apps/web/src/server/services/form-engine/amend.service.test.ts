// Form Engine — amendResponse service tests.
//
// Verifies: correct changedFields computation, no-changes rejection,
// version incrementing, and ForbiddenError on missing permission.

import { beforeEach, describe, expect, it, vi } from 'vitest';

// ── Mock external dependencies before importing the service ───────────────────

vi.mock('../../auth/acl', () => ({
  enforce: vi.fn().mockResolvedValue(true),
}));

vi.mock('../../queues/form-engine-pivot-refresh.queue', () => ({
  formEnginePivotRefreshQueue: { add: vi.fn().mockResolvedValue(undefined) },
}));

vi.mock('@ga10/shared', async (importOriginal) => {
  const original = await importOriginal<typeof import('@ga10/shared')>();
  return {
    ...original,
    buildResponseSchema: vi.fn().mockReturnValue({
      // Accept anything — just return the parsed input verbatim
      parse: (v: Record<string, unknown>) => v,
    }),
  };
});

// ── Imports (after mocks) ─────────────────────────────────────────────────────

import type { RequestContext } from '../../http/context';
import { ForbiddenError, ValidationError } from '../../http/errors';
import { enforce as mockEnforce } from '../../auth/acl';
import { buildResponseSchema } from '@ga10/shared';
import { amendResponse } from './amend.service';

// ── Helpers ───────────────────────────────────────────────────────────────────

const mockedEnforce = vi.mocked(mockEnforce);
const mockedBuildSchema = vi.mocked(buildResponseSchema);

const BASE_RESPONSE = {
  id: 'resp-1',
  formDefinitionId: 'form-def-1',
  recordId: 'rec-1',
  values: { nombre: 'Alice', edad: '30' },
  formDefinition: {
    id: 'form-def-1',
    slug: 'intake',
    fields: [
      { name: 'nombre', type: 'text', required: false },
      { name: 'edad',   type: 'text', required: false },
    ],
  },
};

/** Build a minimal RequestContext stub with configurable Prisma mock. */
function makeCtx(
  prismaOverrides: Partial<{
    findUnique: ReturnType<typeof vi.fn>;
    findFirst: ReturnType<typeof vi.fn>;
    create: ReturnType<typeof vi.fn>;
    update: ReturnType<typeof vi.fn>;
    deleteMany: ReturnType<typeof vi.fn>;
    createMany: ReturnType<typeof vi.fn>;
    logCreate: ReturnType<typeof vi.fn>;
    transaction: ReturnType<typeof vi.fn>;
  }> = {},
): RequestContext {
  const findUnique = prismaOverrides.findUnique ?? vi.fn().mockResolvedValue(BASE_RESPONSE);
  const findFirst  = prismaOverrides.findFirst  ?? vi.fn().mockResolvedValue(null);
  const create     = prismaOverrides.create     ?? vi.fn().mockResolvedValue({ id: 'amend-1', version: 1 });
  const update     = prismaOverrides.update     ?? vi.fn().mockResolvedValue(BASE_RESPONSE);
  const deleteMany = prismaOverrides.deleteMany ?? vi.fn().mockResolvedValue({ count: 1 });
  const createMany = prismaOverrides.createMany ?? vi.fn().mockResolvedValue({ count: 1 });
  const logCreate  = prismaOverrides.logCreate  ?? vi.fn().mockResolvedValue({ id: 'log-1' });

  // The $transaction callback receives a tx mock that mirrors the Prisma shape
  const txMock = {
    form_response_amendment: { create },
    form_response:           { update },
    form_field_value:        { deleteMany, createMany },
    unified_application_log: { create: logCreate },
  };

  const transaction =
    prismaOverrides.transaction ??
    vi.fn().mockImplementation(async (cb: (tx: typeof txMock) => Promise<unknown>) =>
      cb(txMock),
    );

  return {
    requestId: 'req-1',
    ip: '127.0.0.1',
    user: { id: 'user-1', email: 'admin@example.com', roles: ['admin'], officeIds: [] },
    logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } as unknown as RequestContext['logger'],
    prisma: {
      form_response: { findUnique },
      form_response_amendment: { findFirst },
      $transaction: transaction,
    },
    prismaReplica: null,
    redis: {} as unknown as RequestContext['redis'],
    qc: {} as unknown as RequestContext['qc'],
  } as unknown as RequestContext;
}

// ── Tests ─────────────────────────────────────────────────────────────────────

beforeEach(() => {
  vi.clearAllMocks();
  mockedEnforce.mockResolvedValue(true);
  mockedBuildSchema.mockReturnValue({
    parse: (v: Record<string, unknown>) => v,
  } as ReturnType<typeof buildResponseSchema>);
});

describe('amendResponse', () => {
  it('creates an amendment record with the correct changedFields', async () => {
    const createAmend = vi.fn().mockResolvedValue({ id: 'amend-1', version: 1 });
    const ctx = makeCtx({ create: createAmend });

    const result = await amendResponse(ctx, 'resp-1', {
      newValues: { nombre: 'Bob', edad: '30' }, // only nombre changed
    });

    expect(result.amendmentId).toBe('amend-1');
    expect(result.version).toBe(1);
    expect(result.changedFields).toEqual(['nombre']);

    // The create call must have captured changedFields correctly
    expect(createAmend).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          changedFields: ['nombre'],
          version: 1,
        }),
      }),
    );
  });

  it('throws ValidationError when no fields changed', async () => {
    const ctx = makeCtx();

    await expect(
      amendResponse(ctx, 'resp-1', {
        // Values identical to BASE_RESPONSE.values
        newValues: { nombre: 'Alice', edad: '30' },
      }),
    ).rejects.toBeInstanceOf(ValidationError);
  });

  it('increments version: if 2 prior amendments exist, next version is 3', async () => {
    // findFirst returns last amendment at version 2
    const findFirst = vi.fn().mockResolvedValue({ version: 2 });
    const createAmend = vi.fn().mockResolvedValue({ id: 'amend-3', version: 3 });
    const ctx = makeCtx({ findFirst, create: createAmend });

    const result = await amendResponse(ctx, 'resp-1', {
      newValues: { nombre: 'Charlie', edad: '30' },
    });

    expect(result.version).toBe(3);
    expect(createAmend).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ version: 3 }),
      }),
    );
  });

  it('throws ForbiddenError when enforce returns false', async () => {
    mockedEnforce.mockResolvedValue(false);
    const ctx = makeCtx();

    await expect(
      amendResponse(ctx, 'resp-1', {
        newValues: { nombre: 'X', edad: '30' },
      }),
    ).rejects.toBeInstanceOf(ForbiddenError);
  });

  // ── Cross-field re-validation on amend (Phase 4 item #1) ────────────────────

  // Response whose fields envelope carries a `__crossField` gte rule
  // (endDate must be >= startDate). `parseFields` yields [] for the
  // object-shaped envelope, which only affects indexing — not validation.
  const CROSS_FIELD_RESPONSE = {
    ...BASE_RESPONSE,
    values: { startDate: '2025-01-01', endDate: '2025-02-01' },
    formDefinition: {
      id: 'form-def-1',
      slug: 'intake',
      fields: {
        __crossField: [
          {
            kind: 'gte',
            fields: ['endDate', 'startDate'],
            message: 'end before start',
          },
        ],
      },
    },
  };

  it('rejects an amendment that violates a cross-field rule', async () => {
    const findUnique = vi.fn().mockResolvedValue(CROSS_FIELD_RESPONSE);
    const createAmend = vi.fn();
    const ctx = makeCtx({ findUnique, create: createAmend });

    await expect(
      amendResponse(ctx, 'resp-1', {
        // endDate now BEFORE startDate → gte rule fails
        newValues: { startDate: '2025-02-01', endDate: '2025-01-01' },
      }),
    ).rejects.toMatchObject({
      details: { fieldErrors: { endDate: ['end before start'] } },
    });

    // The amendment must NOT have been written when the rule fails.
    expect(createAmend).not.toHaveBeenCalled();
  });

  it('accepts an amendment that satisfies the cross-field rule', async () => {
    const findUnique = vi.fn().mockResolvedValue(CROSS_FIELD_RESPONSE);
    const createAmend = vi.fn().mockResolvedValue({ id: 'amend-1', version: 1 });
    const ctx = makeCtx({ findUnique, create: createAmend });

    const result = await amendResponse(ctx, 'resp-1', {
      // endDate still after startDate, but changed → valid amendment
      newValues: { startDate: '2025-01-01', endDate: '2025-03-01' },
    });

    expect(result.changedFields).toEqual(['endDate']);
    expect(createAmend).toHaveBeenCalledTimes(1);
  });
});
