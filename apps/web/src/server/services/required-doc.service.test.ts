import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as acl from '../auth/acl';
import * as access from './beneficiary-access';

vi.mock('../auth/acl', () => ({ enforce: vi.fn() }));
vi.mock('./beneficiary-access', () => ({ assertBeneficiaryAccess: vi.fn() }));

import {
  listRequiredDocsService,
  attachRequiredDocService,
  toggleRequiredDocService,
  reorderRequiredDocsService,
  requiredDocsByBeneficiaryService,
  countMissingRequiredDocs,
} from './required-doc.service';
import { ConflictError, ForbiddenError } from '../http/errors';

function makeDelegate() {
  return {
    findMany: vi.fn().mockResolvedValue([]),
    findFirst: vi.fn().mockResolvedValue(null),
    aggregate: vi.fn().mockResolvedValue({ _max: { sortOrder: null } }),
    create: vi.fn().mockResolvedValue({ id: 'link-1' }),
    update: vi.fn().mockResolvedValue({ id: 'link-1' }),
  };
}

function makeCtx() {
  const center_required_doc = makeDelegate();
  const service_required_doc = makeDelegate();
  const prisma = {
    center_required_doc,
    service_required_doc,
    center_enrollment: { findMany: vi.fn().mockResolvedValue([]) },
    center_service: { findMany: vi.fn().mockResolvedValue([]) },
    dms: { findMany: vi.fn().mockResolvedValue([]) },
    $transaction: vi.fn((arr: unknown[]) => Promise.resolve(arr)),
  };
  return {
    ctx: {
      prisma: prisma as never,
      user: { id: 'u1', roles: ['admin'], email: 'e', officeIds: [] },
      logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } as never,
    } as never,
    prisma,
  };
}

let h: ReturnType<typeof makeCtx>;
beforeEach(() => {
  vi.clearAllMocks();
  h = makeCtx();
  vi.mocked(acl.enforce).mockResolvedValue(true);
});

// ── authorization guards ───────────────────────────────────────────────────────

describe('authorization', () => {
  it('list throws ForbiddenError when read is denied', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(false);
    await expect(listRequiredDocsService(h.ctx, 'center', 'c1')).rejects.toMatchObject({
      constructor: ForbiddenError, code: 'required_doc_read_denied',
    });
  });

  it('attach throws ForbiddenError when write is denied', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(false);
    await expect(attachRequiredDocService(h.ctx, 'center', 'c1', 'def-1')).rejects.toMatchObject({
      constructor: ForbiddenError, code: 'required_doc_write_denied',
    });
  });

  it('denies when there is no user', async () => {
    const ctx = { ...(h.ctx as object), user: undefined } as never;
    await expect(listRequiredDocsService(ctx, 'center', 'c1')).rejects.toBeInstanceOf(ForbiddenError);
  });

  it('enforces against the service:* resource for parent=service', async () => {
    await listRequiredDocsService(h.ctx, 'service', 's1');
    expect(acl.enforce).toHaveBeenCalledWith(['admin'], 'service:*', 'read');
  });
});

// ── list ─────────────────────────────────────────────────────────────────────

describe('listRequiredDocsService', () => {
  it('queries the parent delegate scoped + non-deleted, ordered by sortOrder', async () => {
    await listRequiredDocsService(h.ctx, 'center', 'c1');
    expect(h.prisma.center_required_doc.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { centerId: 'c1', softDelete: false },
        orderBy: { sortOrder: 'asc' },
      }),
    );
  });
});

// ── attach ─────────────────────────────────────────────────────────────────────

describe('attachRequiredDocService', () => {
  it('creates a new link with sortOrder = max+1 when none exists', async () => {
    h.prisma.center_required_doc.aggregate.mockResolvedValue({ _max: { sortOrder: 4 } });
    await attachRequiredDocService(h.ctx, 'center', 'c1', 'def-1');
    expect(h.prisma.center_required_doc.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ centerId: 'c1', dmsDefId: 'def-1', sortOrder: 5, status: true, softDelete: false }),
    });
  });

  it('defaults sortOrder to 0 when there are no siblings', async () => {
    await attachRequiredDocService(h.ctx, 'service', 's1', 'def-1');
    expect(h.prisma.service_required_doc.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ serviceId: 's1', sortOrder: 0 }),
    });
  });

  it('throws ConflictError when an active link already exists', async () => {
    h.prisma.center_required_doc.findFirst.mockResolvedValue({ id: 'x', softDelete: false, status: true });
    await expect(attachRequiredDocService(h.ctx, 'center', 'c1', 'def-1')).rejects.toMatchObject({
      constructor: ConflictError, code: 'required_doc_already_exists',
    });
  });

  it('re-activates a soft-deleted link instead of creating a new one', async () => {
    h.prisma.center_required_doc.findFirst.mockResolvedValue({ id: 'x', softDelete: true, status: false });
    await attachRequiredDocService(h.ctx, 'center', 'c1', 'def-1');
    expect(h.prisma.center_required_doc.update).toHaveBeenCalledWith({
      where: { id: 'x' },
      data: expect.objectContaining({ softDelete: false, status: true }),
    });
    expect(h.prisma.center_required_doc.create).not.toHaveBeenCalled();
  });
});

// ── toggle / reorder ─────────────────────────────────────────────────────────

describe('toggle + reorder', () => {
  it('toggle on sets status=true, softDelete=false', async () => {
    await toggleRequiredDocService(h.ctx, 'center', 'link-1', true);
    expect(h.prisma.center_required_doc.update).toHaveBeenCalledWith({
      where: { id: 'link-1' },
      data: expect.objectContaining({ softDelete: false, status: true }),
    });
  });

  it('toggle off sets status=false, softDelete=true', async () => {
    await toggleRequiredDocService(h.ctx, 'center', 'link-1', false);
    expect(h.prisma.center_required_doc.update).toHaveBeenCalledWith({
      where: { id: 'link-1' },
      data: expect.objectContaining({ softDelete: true, status: false }),
    });
  });

  it('reorder issues one update per item inside a transaction', async () => {
    await reorderRequiredDocsService(h.ctx, 'center', [
      { id: 'a', sortOrder: 1 },
      { id: 'b', sortOrder: 2 },
    ]);
    expect(h.prisma.center_required_doc.update).toHaveBeenCalledTimes(2);
    expect(h.prisma.$transaction).toHaveBeenCalled();
  });
});

// ── requiredDocsByBeneficiaryService ───────────────────────────────────────────

describe('requiredDocsByBeneficiaryService', () => {
  it('enforces beneficiary read access first', async () => {
    await requiredDocsByBeneficiaryService(h.ctx, 'b1');
    expect(access.assertBeneficiaryAccess).toHaveBeenCalledWith(h.ctx, 'b1', 'read');
  });

  it('returns [] when the beneficiary has no open enrollments', async () => {
    h.prisma.center_enrollment.findMany.mockResolvedValue([]);
    await expect(requiredDocsByBeneficiaryService(h.ctx, 'b1')).resolves.toEqual([]);
  });

  it('unions center + service required docs and flags uploaded ones', async () => {
    h.prisma.center_enrollment.findMany.mockResolvedValue([{ centerId: 'c1' }, { centerId: 'c1' }]);
    h.prisma.center_service.findMany.mockResolvedValue([{ serviceId: 's1' }]);
    h.prisma.center_required_doc.findMany.mockResolvedValue([
      { dmsDefId: 'd1', centerId: 'c1', docDef: { id: 'd1', name: 'ID Card' } },
    ]);
    h.prisma.service_required_doc.findMany.mockResolvedValue([
      { dmsDefId: 'd2', serviceId: 's1', docDef: { id: 'd2', name: 'Consent' } },
    ]);
    // Only d1 was uploaded.
    h.prisma.dms.findMany.mockResolvedValue([{ dmsDefId: 'd1' }]);

    const res = await requiredDocsByBeneficiaryService(h.ctx, 'b1');
    expect(res).toHaveLength(2);
    const d1 = res.find((r) => r.dmsDefId === 'd1')!;
    expect(d1).toMatchObject({ name: 'ID Card', uploaded: true, sources: ['center:c1'] });
    const d2 = res.find((r) => r.dmsDefId === 'd2')!;
    expect(d2).toMatchObject({ name: 'Consent', uploaded: false, sources: ['service:s1'] });
  });

  it('skips the service query when no services are linked', async () => {
    h.prisma.center_enrollment.findMany.mockResolvedValue([{ centerId: 'c1' }]);
    h.prisma.center_service.findMany.mockResolvedValue([]);
    h.prisma.center_required_doc.findMany.mockResolvedValue([
      { dmsDefId: 'd1', centerId: 'c1', docDef: { id: 'd1', name: 'ID Card' } },
    ]);
    await requiredDocsByBeneficiaryService(h.ctx, 'b1');
    expect(h.prisma.service_required_doc.findMany).not.toHaveBeenCalled();
  });

  it('returns [] when enrolled but no required docs are configured', async () => {
    h.prisma.center_enrollment.findMany.mockResolvedValue([{ centerId: 'c1' }]);
    h.prisma.center_required_doc.findMany.mockResolvedValue([]);
    await expect(requiredDocsByBeneficiaryService(h.ctx, 'b1')).resolves.toEqual([]);
    expect(h.prisma.dms.findMany).not.toHaveBeenCalled();
  });
});

describe('countMissingRequiredDocs', () => {
  it('counts the docs that have not been uploaded', async () => {
    h.prisma.center_enrollment.findMany.mockResolvedValue([{ centerId: 'c1' }]);
    h.prisma.center_service.findMany.mockResolvedValue([]);
    h.prisma.center_required_doc.findMany.mockResolvedValue([
      { dmsDefId: 'd1', centerId: 'c1', docDef: { id: 'd1', name: 'A' } },
      { dmsDefId: 'd2', centerId: 'c1', docDef: { id: 'd2', name: 'B' } },
    ]);
    h.prisma.dms.findMany.mockResolvedValue([{ dmsDefId: 'd1' }]);
    await expect(countMissingRequiredDocs(h.ctx, 'b1')).resolves.toBe(1);
  });
});
