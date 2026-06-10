import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as acl from '../auth/acl';

vi.mock('../auth/acl', () => ({ enforce: vi.fn() }));
vi.mock('../repositories/office.repository', () => ({
  getOfficeIdsWithDescendants: vi.fn((_p: unknown, ids: string[]) => Promise.resolve(ids)),
}));
vi.mock('../repositories/beneficiary.repository', () => ({ findBeneficiaryById: vi.fn() }));
vi.mock('../repositories/form.repository', () => ({ findById: vi.fn() }));

import { findBeneficiaryById } from '../repositories/beneficiary.repository';
import { findById as findFormById } from '../repositories/form.repository';
import { submitBeneficiaryFormResponse } from './beneficiary-form-response.service';
import { ForbiddenError, NotFoundError } from '../http/errors';

function makeCtx() {
  return {
    requestId: 'test', ip: '127.0.0.1', prismaReplica: null, redis: {} as never, qc: {} as never,
    logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } as never,
    user: { id: 'u1', email: 'e@e.com', roles: ['editor'], officeIds: ['o1'] },
    prisma: {
      beneficiary_form_assignment: { findFirst: vi.fn() },
      form_response: { create: vi.fn() },
    } as never,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(acl.enforce).mockResolvedValue(true);
});

describe('submitBeneficiaryFormResponse', () => {
  it('forbids when the form:beneficiary permission is missing', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(false);
    await expect(submitBeneficiaryFormResponse(makeCtx() as never, 'b1', 'a1', {})).rejects.toBeInstanceOf(ForbiddenError);
  });

  it('404s a cross-tenant beneficiary', async () => {
    vi.mocked(findBeneficiaryById).mockResolvedValue(null);
    await expect(submitBeneficiaryFormResponse(makeCtx() as never, 'bX', 'a1', {})).rejects.toBeInstanceOf(NotFoundError);
  });

  it('404s an assignment that does not belong to the beneficiary', async () => {
    const ctx = makeCtx();
    vi.mocked(findBeneficiaryById).mockResolvedValue({ id: 'b1', officeId: 'o1' } as never);
    (ctx.prisma.beneficiary_form_assignment.findFirst as ReturnType<typeof vi.fn>).mockResolvedValue(null);
    await expect(submitBeneficiaryFormResponse(ctx as never, 'b1', 'aX', {})).rejects.toBeInstanceOf(NotFoundError);
  });

  it('creates a beneficiary-scoped form_response on a valid submit', async () => {
    const ctx = makeCtx();
    vi.mocked(findBeneficiaryById).mockResolvedValue({ id: 'b1', officeId: 'o1' } as never);
    (ctx.prisma.beneficiary_form_assignment.findFirst as ReturnType<typeof vi.fn>).mockResolvedValue({ id: 'a1', formDefinitionId: 'f1' });
    vi.mocked(findFormById).mockResolvedValue({ id: 'f1', slug: 'wellbeing', version: 2, fields: [] } as never);
    (ctx.prisma.form_response.create as ReturnType<typeof vi.fn>).mockResolvedValue({ id: 'r1' });

    const out = await submitBeneficiaryFormResponse(ctx as never, 'b1', 'a1', {});
    expect(out).toEqual({ id: 'r1' });
    expect(ctx.prisma.form_response.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          formDefinitionId: 'f1', recordModel: 'beneficiary', recordId: 'b1', status: 'submitted', schemaVersion: 2, userId: 'u1',
        }),
      }),
    );
  });
});
