// Portal-scope tests — the second-most-important invariant: a portal
// session can ONLY read its own beneficiary + own DMS. The `where` clause
// passed to Prisma must always pin `id` (beneficiary) or `(model, modelId)`
// (DMS) to the JWT claim, never the request payload.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NotFoundError } from '../http/errors';
import { findOwnDmsById, getOwnBeneficiary, listOwnDms } from './portal.service';

const claims = {
  sub: 'pa-1',
  beneficiaryId: 'b-1',
  email: 'jane@example.com',
  role: 'portal' as const,
  aud: 'portal' as const,
  sessionVersion: 0,
  otpVerifiedAt: 0,
  familyId: 'fam-1',
  iat: 0,
};

const beneficiaryFindFirst = vi.fn();
const dmsFindMany = vi.fn();
const dmsFindFirst = vi.fn();

const ctx = {
  requestId: 'test-req',
  ip: '127.0.0.1',
  prisma: {
    beneficiary: { findFirst: beneficiaryFindFirst },
    dms: { findMany: dmsFindMany, findFirst: dmsFindFirst },
  } as never,
  prismaReplica: null as never,
  redis: {} as never,
  qc: {} as never,
  logger: { child: () => ({ error: () => {}, info: () => {}, warn: () => {} }) } as never,
};

beforeEach(() => {
  beneficiaryFindFirst.mockReset();
  dmsFindMany.mockReset();
  dmsFindFirst.mockReset();
});

describe('getOwnBeneficiary', () => {
  it('queries by the JWT beneficiaryId (not by any request input)', async () => {
    beneficiaryFindFirst.mockResolvedValue({
      id: 'b-1',
      firstName: 'Jane',
      lastName: 'Doe',
      email: 'jane@example.com',
      birthDate: null,
      status: 'active',
    });
    await getOwnBeneficiary(ctx, claims);
    expect(beneficiaryFindFirst).toHaveBeenCalledWith({
      where: { id: 'b-1', softDelete: false },
      select: {
        id: true,
        firstName: true,
        lastName: true,
        email: true,
        birthDate: true,
        status: true,
      },
    });
  });

  it('throws 404 when the beneficiary is soft-deleted / missing', async () => {
    beneficiaryFindFirst.mockResolvedValue(null);
    await expect(getOwnBeneficiary(ctx, claims)).rejects.toBeInstanceOf(NotFoundError);
  });
});

describe('listOwnDms', () => {
  it('always pins where to (model=beneficiary, modelId=claims.beneficiaryId)', async () => {
    dmsFindMany.mockResolvedValue([]);
    await listOwnDms(ctx, claims);
    const args = dmsFindMany.mock.calls[0]?.[0];
    expect(args.where).toMatchObject({
      model: 'beneficiary',
      modelId: 'b-1',
      softDelete: false,
    });
  });
});

describe('findOwnDmsById', () => {
  it("refuses to return another beneficiary's file (404)", async () => {
    dmsFindFirst.mockResolvedValue(null);
    await expect(findOwnDmsById(ctx, claims, 'dms-other')).rejects.toBeInstanceOf(
      NotFoundError,
    );
    const args = dmsFindFirst.mock.calls[0]?.[0];
    // The id is the user-supplied param, but model+modelId are pinned to
    // the JWT — Prisma's WHERE is AND'd, so a stolen dms-id from another
    // beneficiary returns null.
    expect(args.where).toMatchObject({
      id: 'dms-other',
      model: 'beneficiary',
      modelId: 'b-1',
    });
  });
});
