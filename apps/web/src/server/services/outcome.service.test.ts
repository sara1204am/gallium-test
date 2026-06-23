// Unit tests for outcome.service.ts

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
import { assertBeneficiaryAccess } from './beneficiary-access';

import {
  listMeasurementsForBeneficiary,
  indicatorTrendForBeneficiary,
  summaryForBeneficiary,
  listIndicatorsService,
  createIndicatorService,
} from './outcome.service';
import { ForbiddenError, ConflictError } from '../http/errors';

// ── helpers ───────────────────────────────────────────────────────────────────

const NOW = new Date('2026-06-01T10:00:00Z');
const LATER = new Date('2026-06-15T10:00:00Z');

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

function makePrisma(overrides?: {
  measurements?: unknown[];
  indicators?: unknown[];
  scales?: unknown[];
  indicatorFindUnique?: unknown;
}) {
  return {
    measurement: {
      findMany: vi.fn().mockResolvedValue(overrides?.measurements ?? []),
    },
    indicator: {
      findMany: vi.fn().mockResolvedValue(overrides?.indicators ?? []),
      findFirst: vi.fn().mockResolvedValue(overrides?.indicatorFindUnique ?? null),
      findUnique: vi.fn().mockResolvedValue(null),
      count: vi.fn().mockResolvedValue(0),
      create: vi.fn().mockResolvedValue({ id: 'ind1', code: 'test', name: 'Test', softDelete: false, status: true, scaleId: 'sc1', domain: null, nameTranslations: null, createdAt: null, updatedAt: 0 }),
      update: vi.fn().mockResolvedValue({}),
    },
    measurement_scale: {
      findMany: vi.fn().mockResolvedValue(overrides?.scales ?? []),
    },
  } as unknown as PrismaClient;
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(acl.enforce).mockResolvedValue(true);
  vi.mocked(assertBeneficiaryAccess).mockResolvedValue({ id: 'b1', officeId: 'o1' } as never);
});

// ── listMeasurementsForBeneficiary ────────────────────────────────────────────

describe('listMeasurementsForBeneficiary', () => {
  it('calls assertBeneficiaryAccess and returns measurements', async () => {
    const measurement = {
      id: 'm1',
      indicatorId: 'ind1',
      beneficiaryId: 'b1',
      officeId: 'o1',
      scaleId: 'sc1',
      valueNum: 3,
      valueCode: '3',
      measuredOn: NOW,
      sourceResponseId: 'resp1',
      sourceAssignmentId: 'a1',
      sourceFieldName: 'rating',
      sourceFormDefinitionId: 'fd1',
      createdAt: NOW,
      updatedAt: 1000,
    };
    const prisma = makePrisma({
      measurements: [measurement],
      indicators: [{ id: 'ind1', code: 'rating_score', name: 'Rating Score' }],
      scales: [{ id: 'sc1', code: 'likert_5', kind: 'ordinal' }],
    });
    const ctx = makeCtx(prisma);

    const result = await listMeasurementsForBeneficiary(ctx, 'b1', {});

    expect(assertBeneficiaryAccess).toHaveBeenCalledWith(ctx, 'b1', 'read');
    expect(result).toHaveLength(1);
    // biome-ignore lint/style/noNonNullAssertion: toHaveLength(1) guards this
    expect(result[0]!.indicatorCode).toBe('rating_score');
    // biome-ignore lint/style/noNonNullAssertion: toHaveLength(1) guards this
    expect(result[0]!.scaleCode).toBe('likert_5');
    // biome-ignore lint/style/noNonNullAssertion: toHaveLength(1) guards this
    expect(result[0]!.valueNum).toBe(3);
  });
});

// ── indicatorTrendForBeneficiary ──────────────────────────────────────────────

describe('indicatorTrendForBeneficiary', () => {
  it('computes delta for ordinal scale', async () => {
    const measurements = [
      {
        id: 'm1',
        indicatorId: 'ind1',
        beneficiaryId: 'b1',
        officeId: 'o1',
        scaleId: 'sc1',
        valueNum: 2,
        valueCode: '2',
        measuredOn: NOW,
        sourceResponseId: 'resp1',
        sourceAssignmentId: 'a1',
        sourceFieldName: 'rating',
        sourceFormDefinitionId: 'fd1',
        createdAt: NOW,
        updatedAt: 1000,
      },
      {
        id: 'm2',
        indicatorId: 'ind1',
        beneficiaryId: 'b1',
        officeId: 'o1',
        scaleId: 'sc1',
        valueNum: 4,
        valueCode: '4',
        measuredOn: LATER,
        sourceResponseId: 'resp2',
        sourceAssignmentId: 'a2',
        sourceFieldName: 'rating',
        sourceFormDefinitionId: 'fd1',
        createdAt: LATER,
        updatedAt: 2000,
      },
    ];
    const prisma = makePrisma({
      measurements,
      indicators: [{ id: 'ind1', code: 'rating_score', name: 'Rating Score' }],
      scales: [{ id: 'sc1', code: 'likert_5', kind: 'ordinal' }],
    });
    const ctx = makeCtx(prisma);

    const result = await indicatorTrendForBeneficiary(ctx, 'b1');

    expect(result).toHaveLength(1);
    // biome-ignore lint/style/noNonNullAssertion: toHaveLength(1) guards this
    expect(result[0]!.delta).toBe(2); // 4 - 2
    // biome-ignore lint/style/noNonNullAssertion: toHaveLength(1) guards this
    expect(result[0]!.points).toHaveLength(2);
  });

  it('does NOT compute delta for categorical scale', async () => {
    const measurements = [
      {
        id: 'm1',
        indicatorId: 'ind1',
        beneficiaryId: 'b1',
        officeId: 'o1',
        scaleId: 'sc2',
        valueNum: null,
        valueCode: 'low',
        measuredOn: NOW,
        sourceResponseId: 'resp1',
        sourceAssignmentId: 'a1',
        sourceFieldName: 'risk',
        sourceFormDefinitionId: 'fd1',
        createdAt: NOW,
        updatedAt: 1000,
      },
      {
        id: 'm2',
        indicatorId: 'ind1',
        beneficiaryId: 'b1',
        officeId: 'o1',
        scaleId: 'sc2',
        valueNum: null,
        valueCode: 'high',
        measuredOn: LATER,
        sourceResponseId: 'resp2',
        sourceAssignmentId: 'a2',
        sourceFieldName: 'risk',
        sourceFormDefinitionId: 'fd1',
        createdAt: LATER,
        updatedAt: 2000,
      },
    ];
    const prisma = makePrisma({
      measurements,
      indicators: [{ id: 'ind1', code: 'overall_case_risk', name: 'Case Risk' }],
      scales: [{ id: 'sc2', code: 'risk_cat', kind: 'categorical' }],
    });
    const ctx = makeCtx(prisma);

    const result = await indicatorTrendForBeneficiary(ctx, 'b1');

    expect(result).toHaveLength(1);
    // biome-ignore lint/style/noNonNullAssertion: toHaveLength(1) guards this
    expect(result[0]!.delta).toBeNull();
  });
});

// ── summaryForBeneficiary ─────────────────────────────────────────────────────

describe('summaryForBeneficiary', () => {
  it('returns latest per indicator + count', async () => {
    // 3 measurements: 2 for ind1 (latest first since repo orders desc), 1 for ind2
    const measurements = [
      {
        id: 'm2',
        indicatorId: 'ind1',
        beneficiaryId: 'b1',
        officeId: 'o1',
        scaleId: 'sc1',
        valueNum: 4,
        valueCode: '4',
        measuredOn: LATER,
        sourceResponseId: 'resp2',
        sourceAssignmentId: 'a2',
        sourceFieldName: 'rating',
        sourceFormDefinitionId: 'fd1',
        createdAt: LATER,
        updatedAt: 2000,
      },
      {
        id: 'm1',
        indicatorId: 'ind1',
        beneficiaryId: 'b1',
        officeId: 'o1',
        scaleId: 'sc1',
        valueNum: 2,
        valueCode: '2',
        measuredOn: NOW,
        sourceResponseId: 'resp1',
        sourceAssignmentId: 'a1',
        sourceFieldName: 'rating',
        sourceFormDefinitionId: 'fd1',
        createdAt: NOW,
        updatedAt: 1000,
      },
      {
        id: 'm3',
        indicatorId: 'ind2',
        beneficiaryId: 'b1',
        officeId: 'o1',
        scaleId: 'sc1',
        valueNum: 3,
        valueCode: '3',
        measuredOn: NOW,
        sourceResponseId: 'resp3',
        sourceAssignmentId: 'a3',
        sourceFieldName: 'satisfaction',
        sourceFormDefinitionId: 'fd1',
        createdAt: NOW,
        updatedAt: 1000,
      },
    ];
    const prisma = makePrisma({
      measurements,
      indicators: [
        { id: 'ind1', code: 'rating_score', name: 'Rating Score' },
        { id: 'ind2', code: 'satisfaction', name: 'Satisfaction' },
      ],
    });
    const ctx = makeCtx(prisma);

    const result = await summaryForBeneficiary(ctx, 'b1');

    expect(result).toHaveLength(2);
    const ind1Summary = result.find((r) => r.indicatorId === 'ind1');
    expect(ind1Summary?.count).toBe(2);
    expect(ind1Summary?.latestValueCode).toBe('4'); // first in the desc-ordered list

    const ind2Summary = result.find((r) => r.indicatorId === 'ind2');
    expect(ind2Summary?.count).toBe(1);
  });
});

// ── listIndicatorsService ─────────────────────────────────────────────────────

describe('listIndicatorsService', () => {
  it('throws ForbiddenError when enforce returns false', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(false);
    const prisma = makePrisma();
    const ctx = makeCtx(prisma);

    await expect(listIndicatorsService(ctx, { limit: 50 })).rejects.toBeInstanceOf(ForbiddenError);
  });
});

// ── createIndicatorService ────────────────────────────────────────────────────

describe('createIndicatorService', () => {
  it('throws ConflictError on duplicate code', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    const prisma = makePrisma();
    // Override findUnique to return a result (code exists)
    vi.mocked(prisma.indicator.findUnique).mockResolvedValue({ id: 'existing' } as never);
    const ctx = makeCtx(prisma);

    await expect(
      createIndicatorService(ctx, {
        code: 'existing_code',
        name: 'Test',
        scaleId: 'sc1',
        status: true,
      }),
    ).rejects.toBeInstanceOf(ConflictError);
  });
});
