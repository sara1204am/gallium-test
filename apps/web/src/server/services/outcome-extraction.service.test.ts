// Unit tests for outcome-extraction.service and non-fatal hook in
// beneficiary-form.service (submitForm auto-approve + approveForm).

import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { PrismaClient } from '@prisma/client';

// ── module mocks ──────────────────────────────────────────────────────────────

vi.mock('../auth/acl', () => ({ enforce: vi.fn() }));
vi.mock('../auth/office-scope', () => ({ resolveOfficeScope: vi.fn() }));
vi.mock('./beneficiary-access', () => ({
  assertBeneficiaryAccess: vi.fn().mockResolvedValue({ id: 'b1', officeId: 'o1' }),
}));
vi.mock('../queues/notification.queue', () => ({
  notificationQueue: { add: vi.fn() },
}));

import * as acl from '../auth/acl';
import * as officeScope from '../auth/office-scope';

import { extractMeasurementsForAssignment } from './outcome-extraction.service';

// ── helpers ───────────────────────────────────────────────────────────────────

const NOW = new Date('2026-06-01T10:00:00Z');

function makeExtractPrisma(overrides?: {
  assignment?: unknown;
  response?: unknown;
  bindings?: unknown[];
  scaleOptions?: unknown[];
  transactionImpl?: (fn: (tx: unknown) => Promise<unknown>) => Promise<unknown>;
  beneficiaryUpdate?: ReturnType<typeof vi.fn>;
}) {
  const measurementDeleteMany = vi.fn().mockResolvedValue({ count: 0 });
  const measurementCreateMany = vi.fn().mockResolvedValue({ count: 0 });

  const tx = {
    measurement: {
      deleteMany: measurementDeleteMany,
      createMany: measurementCreateMany,
    },
  };

  const transactionImpl =
    overrides?.transactionImpl ??
    ((fn: (t: typeof tx) => Promise<unknown>) => fn(tx));

  const beneficiaryUpdate = overrides?.beneficiaryUpdate ?? vi.fn().mockResolvedValue({});

  return {
    _tx: tx,
    _beneficiaryUpdate: beneficiaryUpdate,
    prisma: {
      beneficiary_form_assignment: {
        findUnique: vi.fn().mockResolvedValue(
          overrides?.assignment !== undefined
            ? overrides.assignment
            : {
                id: 'a1',
                beneficiaryId: 'b1',
                formDefinitionId: 'fd1',
                beneficiary: { officeId: 'o1' },
              },
        ),
      },
      form_response: {
        findFirst: vi.fn().mockResolvedValue(
          overrides?.response !== undefined
            ? overrides.response
            : {
                id: 'resp1',
                values: {},
                submittedAt: NOW,
              },
        ),
      },
      indicator_field_binding: {
        findMany: vi.fn().mockResolvedValue(overrides?.bindings ?? []),
      },
      scale_option: {
        findMany: vi.fn().mockResolvedValue(overrides?.scaleOptions ?? []),
      },
      measurement: {
        deleteMany: measurementDeleteMany,
        createMany: measurementCreateMany,
      },
      beneficiary: {
        update: beneficiaryUpdate,
      },
      $transaction: vi.fn(transactionImpl),
    } as unknown as PrismaClient,
  };
}

function makeCtx(prisma: PrismaClient) {
  return {
    requestId: 'test',
    ip: '127.0.0.1',
    prismaReplica: null,
    redis: {} as never,
    qc: {} as never,
    logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } as never,
    user: { id: 'u1', email: 'e@e.com', roles: ['editor'], officeIds: ['o1'] },
    prisma,
  };
}

// ── Extraction tests ──────────────────────────────────────────────────────────

describe('extractMeasurementsForAssignment', () => {
  beforeEach(() => vi.clearAllMocks());

  it('returns {inserted:0} when assignment not found', async () => {
    const { prisma } = makeExtractPrisma({ assignment: null });
    const ctx = makeCtx(prisma);
    const result = await extractMeasurementsForAssignment(ctx, 'missing');
    expect(result).toEqual({ inserted: 0 });
  });

  it('returns {inserted:0} when no form_response found', async () => {
    const { prisma } = makeExtractPrisma({ response: null });
    const ctx = makeCtx(prisma);
    const result = await extractMeasurementsForAssignment(ctx, 'a1');
    expect(result).toEqual({ inserted: 0 });
  });

  it('returns {inserted:0} when no bindings found and calls deleteMany', async () => {
    const { prisma } = makeExtractPrisma({ bindings: [] });
    const ctx = makeCtx(prisma);
    const result = await extractMeasurementsForAssignment(ctx, 'a1');
    expect(result).toEqual({ inserted: 0 });
    expect(prisma.measurement.deleteMany).toHaveBeenCalledWith({
      where: { sourceResponseId: 'resp1' },
    });
  });

  it('extracts correct measurement rows from bindings', async () => {
    const binding = {
      id: 'bind1',
      fieldName: 'overall_rating',
      indicatorId: 'ind1',
      scaleId: 'scale1',
      valueMap: null,
      indicator: { id: 'ind1', code: 'satisfaction_usefulness' },
    };
    const scaleOption = {
      id: 'so1',
      scaleId: 'scale1',
      code: '3',
      rank: 3,
      isNA: false,
      label: 'Neutral',
      labelTranslations: null,
      sortOrder: 3,
    };
    const response = {
      id: 'resp1',
      values: { overall_rating: '3' },
      submittedAt: NOW,
    };

    const { prisma, _tx } = makeExtractPrisma({
      bindings: [binding],
      scaleOptions: [scaleOption],
      response,
    });
    const ctx = makeCtx(prisma);
    const result = await extractMeasurementsForAssignment(ctx, 'a1');

    expect(result.inserted).toBe(1);
    expect(_tx.measurement.createMany).toHaveBeenCalledOnce();
    // biome-ignore lint/style/noNonNullAssertion: checked by toHaveBeenCalledOnce
    const callArg = (_tx.measurement.createMany as ReturnType<typeof vi.fn>).mock.calls[0]![0] as {
      data: Array<{ valueCode: string; valueNum: number | null }>;
    };
    // biome-ignore lint/style/noNonNullAssertion: row exists
    expect(callArg.data[0]!.valueCode).toBe('3');
    // biome-ignore lint/style/noNonNullAssertion: row exists
    expect(callArg.data[0]!.valueNum).toBe(3);
  });

  it('applies valueMap remap', async () => {
    const binding = {
      id: 'bind1',
      fieldName: 'field1',
      indicatorId: 'ind1',
      scaleId: 'scale1',
      valueMap: { A: '3' },
      indicator: { id: 'ind1', code: 'test_indicator' },
    };
    const scaleOption = {
      id: 'so1',
      scaleId: 'scale1',
      code: '3',
      rank: 3,
      isNA: false,
      label: 'Three',
      labelTranslations: null,
      sortOrder: 3,
    };
    const response = {
      id: 'resp1',
      values: { field1: 'A' },
      submittedAt: NOW,
    };

    const { prisma, _tx } = makeExtractPrisma({
      bindings: [binding],
      scaleOptions: [scaleOption],
      response,
    });
    const ctx = makeCtx(prisma);
    const result = await extractMeasurementsForAssignment(ctx, 'a1');

    expect(result.inserted).toBe(1);
    // biome-ignore lint/style/noNonNullAssertion: checked by toHaveBeenCalledOnce
    const callArg = (_tx.measurement.createMany as ReturnType<typeof vi.fn>).mock.calls[0]![0] as {
      data: Array<{ valueCode: string; valueNum: number | null }>;
    };
    // biome-ignore lint/style/noNonNullAssertion: row exists
    expect(callArg.data[0]!.valueCode).toBe('3');
    // biome-ignore lint/style/noNonNullAssertion: row exists
    expect(callArg.data[0]!.valueNum).toBe(3);
  });

  it('isNA option sets valueNum to null', async () => {
    const binding = {
      id: 'bind1',
      fieldName: 'field1',
      indicatorId: 'ind1',
      scaleId: 'scale1',
      valueMap: null,
      indicator: { id: 'ind1', code: 'test_indicator' },
    };
    const scaleOption = {
      id: 'so1',
      scaleId: 'scale1',
      code: 'na',
      rank: null,
      isNA: true,
      label: 'N/A',
      labelTranslations: null,
      sortOrder: 0,
    };
    const response = {
      id: 'resp1',
      values: { field1: 'na' },
      submittedAt: NOW,
    };

    const { prisma, _tx } = makeExtractPrisma({
      bindings: [binding],
      scaleOptions: [scaleOption],
      response,
    });
    const ctx = makeCtx(prisma);
    await extractMeasurementsForAssignment(ctx, 'a1');

    // biome-ignore lint/style/noNonNullAssertion: checked by toHaveBeenCalledOnce
    const callArg = (_tx.measurement.createMany as ReturnType<typeof vi.fn>).mock.calls[0]![0] as {
      data: Array<{ valueNum: number | null }>;
    };
    // biome-ignore lint/style/noNonNullAssertion: row exists
    expect(callArg.data[0]!.valueNum).toBeNull();
  });

  it('idempotent: deleteMany called with sourceResponseId before createMany', async () => {
    const callOrder: string[] = [];
    const measurementDeleteMany = vi.fn().mockImplementation(() => {
      callOrder.push('deleteMany');
      return Promise.resolve({ count: 0 });
    });
    const measurementCreateMany = vi.fn().mockImplementation(() => {
      callOrder.push('createMany');
      return Promise.resolve({ count: 0 });
    });

    const tx = {
      measurement: {
        deleteMany: measurementDeleteMany,
        createMany: measurementCreateMany,
      },
    };

    const binding = {
      id: 'bind1',
      fieldName: 'field1',
      indicatorId: 'ind1',
      scaleId: 'scale1',
      valueMap: null,
      indicator: { id: 'ind1', code: 'test_indicator' },
    };
    const scaleOption = {
      id: 'so1',
      scaleId: 'scale1',
      code: '1',
      rank: 1,
      isNA: false,
      label: 'One',
      labelTranslations: null,
      sortOrder: 1,
    };
    const response = {
      id: 'resp1',
      values: { field1: '1' },
      submittedAt: NOW,
    };

    const { prisma } = makeExtractPrisma({
      bindings: [binding],
      scaleOptions: [scaleOption],
      response,
      transactionImpl: (fn: (t: typeof tx) => Promise<unknown>) => fn(tx),
    });
    const ctx = makeCtx(prisma);
    await extractMeasurementsForAssignment(ctx, 'a1');

    expect(callOrder).toEqual(['deleteMany', 'createMany']);
    expect(measurementDeleteMany).toHaveBeenCalledWith({ where: { sourceResponseId: 'resp1' } });
  });

  it('overall_case_risk binding triggers beneficiary.riskLevelCt update', async () => {
    const binding = {
      id: 'bind1',
      fieldName: 'risk',
      indicatorId: 'ind-risk',
      scaleId: 'scale1',
      valueMap: null,
      indicator: { id: 'ind-risk', code: 'overall_case_risk' },
    };
    const scaleOption = {
      id: 'so1',
      scaleId: 'scale1',
      code: 'high',
      rank: 3,
      isNA: false,
      label: 'High',
      labelTranslations: null,
      sortOrder: 3,
    };
    const response = {
      id: 'resp1',
      values: { risk: 'high' },
      submittedAt: NOW,
    };

    const beneficiaryUpdate = vi.fn().mockResolvedValue({});
    const { prisma } = makeExtractPrisma({
      bindings: [binding],
      scaleOptions: [scaleOption],
      response,
      beneficiaryUpdate,
    });
    const ctx = makeCtx(prisma);
    await extractMeasurementsForAssignment(ctx, 'a1');

    expect(beneficiaryUpdate).toHaveBeenCalledOnce();
    // biome-ignore lint/style/noNonNullAssertion: checked by toHaveBeenCalledOnce
    const updateCall = beneficiaryUpdate.mock.calls[0]![0] as {
      where: { id: string };
      data: { riskLevelCt: string };
    };
    // biome-ignore lint/style/noNonNullAssertion: arg exists
    expect(updateCall!.where.id).toBe('b1');
    // biome-ignore lint/style/noNonNullAssertion: arg exists
    expect(updateCall!.data.riskLevelCt).toBe('high');
  });

  it('skips null/empty field values and returns {inserted:0}', async () => {
    const binding = {
      id: 'bind1',
      fieldName: 'field1',
      indicatorId: 'ind1',
      scaleId: 'scale1',
      valueMap: null,
      indicator: { id: 'ind1', code: 'test_indicator' },
    };
    const response = {
      id: 'resp1',
      values: { field1: '' },
      submittedAt: NOW,
    };

    const { prisma, _tx } = makeExtractPrisma({
      bindings: [binding],
      scaleOptions: [],
      response,
    });
    const ctx = makeCtx(prisma);
    const result = await extractMeasurementsForAssignment(ctx, 'a1');

    expect(result.inserted).toBe(0);
    expect(_tx.measurement.createMany).not.toHaveBeenCalled();
  });
});

// ── Hook non-fatality tests ───────────────────────────────────────────────────
// These re-mock the extraction service to throw, then verify beneficiary-form
// still resolves + logs a warning.

describe('hook non-fatality in beneficiary-form.service', () => {
  beforeEach(() => vi.clearAllMocks());

  it('submitForm (auto-approve) resolves even if extraction throws', async () => {
    // Mock extraction to throw
    vi.doMock('./outcome-extraction.service', () => ({
      extractMeasurementsForAssignment: vi.fn().mockRejectedValue(new Error('boom')),
    }));

    // Re-import after mock
    const { submitForm } = await import('./beneficiary-form.service');

    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(officeScope.resolveOfficeScope).mockResolvedValue(['o1']);

    const prisma = {
      beneficiary_form_assignment: {
        findUnique: vi.fn().mockResolvedValue({
          id: 'a1',
          beneficiaryId: 'b1',
          formDefinitionId: 'fd1',
          approvalRequired: false,
          formStatus: null,
        }),
      },
      form_response: {
        findFirst: vi.fn().mockResolvedValue(null),
        create: vi.fn().mockResolvedValue({ id: 'resp-1' }),
        update: vi.fn().mockResolvedValue({ id: 'resp-1' }),
        updateMany: vi.fn().mockResolvedValue({ count: 1 }),
      },
      $transaction: vi.fn((fn: (tx: unknown) => Promise<unknown>) =>
        fn({
          form_response: {
            findFirst: vi.fn().mockResolvedValue(null),
            create: vi.fn().mockResolvedValue({ id: 'resp-1' }),
            update: vi.fn().mockResolvedValue({ id: 'resp-1' }),
          },
          beneficiary_form_assignment: { update: vi.fn().mockResolvedValue({}) },
        }),
      ),
    } as unknown as PrismaClient;

    const warnFn = vi.fn();
    const ctx = {
      requestId: 'test',
      ip: '127.0.0.1',
      prismaReplica: null,
      redis: {} as never,
      qc: {} as never,
      logger: { info: vi.fn(), warn: warnFn, error: vi.fn() } as never,
      user: { id: 'u1', email: 'e@e.com', roles: ['editor'], officeIds: ['o1'] },
      prisma,
    };

    const result = await submitForm(ctx, 'a1', { q: 'v' });
    expect(result.formStatus).toBe('approved');
    expect(warnFn).toHaveBeenCalledWith(
      expect.objectContaining({ assignmentId: 'a1' }),
      'outcome extraction failed',
    );

    vi.doUnmock('./outcome-extraction.service');
  });

  it('approveForm resolves even if extraction throws', async () => {
    vi.doMock('./outcome-extraction.service', () => ({
      extractMeasurementsForAssignment: vi.fn().mockRejectedValue(new Error('boom')),
    }));

    const { approveForm } = await import('./beneficiary-form.service');

    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(officeScope.resolveOfficeScope).mockResolvedValue(['o1']);

    const prisma = {
      beneficiary_form_assignment: {
        findUnique: vi.fn().mockResolvedValue({
          id: 'a1',
          beneficiaryId: 'b1',
          formDefinitionId: 'fd1',
          formStatus: 'pending_approval',
          approverRoles: ['editor'],
          beneficiary: { officeId: 'o1' },
        }),
      },
      $transaction: vi.fn((fn: (tx: unknown) => Promise<unknown>) =>
        fn({
          beneficiary_form_assignment: { update: vi.fn().mockResolvedValue({}) },
          form_response: { updateMany: vi.fn().mockResolvedValue({ count: 1 }) },
        }),
      ),
    } as unknown as PrismaClient;

    const warnFn = vi.fn();
    const ctx = {
      requestId: 'test',
      ip: '127.0.0.1',
      prismaReplica: null,
      redis: {} as never,
      qc: {} as never,
      logger: { info: vi.fn(), warn: warnFn, error: vi.fn() } as never,
      user: { id: 'u1', email: 'e@e.com', roles: ['editor'], officeIds: ['o1'] },
      prisma,
    };

    await expect(approveForm(ctx, 'a1')).resolves.toBeUndefined();
    expect(warnFn).toHaveBeenCalledWith(
      expect.objectContaining({ assignmentId: 'a1' }),
      'outcome extraction failed',
    );

    vi.doUnmock('./outcome-extraction.service');
  });
});
