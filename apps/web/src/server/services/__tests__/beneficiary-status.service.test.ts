/**
 * CRIT-2 — `setBeneficiaryStatus` is the chokepoint that flips a portal
 * beneficiary between `active` / `suspended` / `pending_verification` /
 * `inactive` (or applies a soft-delete). Its only security-critical
 * contract is that it bumps `sessionVersion` so every active portal v2
 * JWT is invalidated. The other clauses (status, audit fields, optional
 * soft-delete) are the boring-but-required audit trail.
 */
import { describe, expect, it, vi } from 'vitest';
import type { PrismaClient } from '@prisma/client';
import { NotFoundError } from '../../http/errors';
import { setBeneficiaryStatus } from '../beneficiary-status.service';

function makePrismaMock(opts: {
  exists?: boolean;
  updatedRow?: Record<string, unknown>;
} = {}) {
  const exists = opts.exists ?? true;
  const update = vi.fn().mockImplementation(async ({ data, where }) => {
    if (!exists) {
      const err = new Error('Record not found') as Error & { code: string };
      err.code = 'P2025';
      throw err;
    }
    return {
      id: where.id,
      ...data,
      ...(opts.updatedRow ?? {}),
    };
  });
  return {
    prisma: { beneficiary: { update } } as unknown as PrismaClient,
    update,
  };
}

describe('setBeneficiaryStatus', () => {
  it('bumps sessionVersion so every active portal v2 JWT is invalidated', async () => {
    const { prisma, update } = makePrismaMock();
    const before = Date.now();
    await setBeneficiaryStatus(prisma, 'ben-1', 'suspended', { reason: 'staff_action' });
    const after = Date.now();

    expect(update).toHaveBeenCalledTimes(1);
    const call = update.mock.calls[0]![0] as { data: Record<string, unknown> };
    expect(call.data).toMatchObject({ status: 'suspended' });
    // The CRIT-2 invariant: { increment: 1 } — not a static value, not a
    // re-stamp of the previous version.
    expect(call.data.sessionVersion).toEqual({ increment: 1 });
    // The audit watermark is stamped in the same update (no race window).
    expect(call.data.lastStatusChangeAt).toBeInstanceOf(Date);
    const ts = (call.data.lastStatusChangeAt as Date).getTime();
    expect(ts).toBeGreaterThanOrEqual(before);
    expect(ts).toBeLessThanOrEqual(after);
    expect(call.data.lastStatusChangeReason).toBe('staff_action');
  });

  it('flips softDelete and stamps softDeletedAt when opts.softDelete=true', async () => {
    const { prisma, update } = makePrismaMock();
    await setBeneficiaryStatus(prisma, 'ben-2', 'suspended', {
      reason: 'gdpr_request',
      softDelete: true,
    });

    expect(update).toHaveBeenCalledTimes(1);
    const call = update.mock.calls[0]![0] as { data: Record<string, unknown> };
    expect(call.data).toMatchObject({ softDelete: true });
    expect(call.data.softDeletedAt).toBeInstanceOf(Date);
    // sessionVersion still bumps even on soft-delete — the user must be
    // forcibly logged out.
    expect(call.data.sessionVersion).toEqual({ increment: 1 });
  });

  it('leaves softDelete untouched when opts.softDelete is omitted', async () => {
    const { prisma, update } = makePrismaMock();
    await setBeneficiaryStatus(prisma, 'ben-3', 'active', { reason: 'reactivated' });

    const call = update.mock.calls[0]![0] as { data: Record<string, unknown> };
    expect(call.data).not.toHaveProperty('softDelete');
    expect(call.data).not.toHaveProperty('softDeletedAt');
    expect(call.data.status).toBe('active');
  });

  it('throws NotFoundError when the beneficiary row does not exist', async () => {
    const { prisma } = makePrismaMock({ exists: false });
    await expect(
      setBeneficiaryStatus(prisma, 'missing', 'suspended', { reason: 'x' }),
    ).rejects.toBeInstanceOf(NotFoundError);
  });
});
