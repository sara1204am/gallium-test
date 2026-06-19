import { beforeEach, describe, expect, it, vi } from 'vitest';

// ── Mocks ─────────────────────────────────────────────────────────────────────
vi.mock('./beneficiary-access', () => ({
  assertBeneficiaryAccess: vi.fn().mockResolvedValue({ id: 'b1', officeId: 'off1' }),
}));

import { assertBeneficiaryAccess } from './beneficiary-access';

// We mock prisma on the ctx object directly, not via vi.mock('prisma')
// because the service uses ctx.prisma.<model>.<method>

const makePrisma = () => ({
  beneficiary: { findFirst: vi.fn() },
  office_center: { findMany: vi.fn() },
  center: { findMany: vi.fn() },
  center_service: { findMany: vi.fn() },
  service_activity: { findMany: vi.fn() },
  center_enrollment: { findFirst: vi.fn() },
});

type MockPrisma = ReturnType<typeof makePrisma>;

function makeCtx(prisma: MockPrisma) {
  return {
    requestId: 'test',
    ip: '127.0.0.1',
    prisma: prisma as never,
    prismaReplica: null,
    redis: {} as never,
    qc: {} as never,
    logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } as never,
    user: { id: 'u1', email: 'e@e.com', roles: ['editor'], officeIds: ['off1'] },
  };
}

const svcA: { service: { id: string; code: string; name: string; nameTranslations: null; icon: null; color: null } } = {
  service: { id: 'svc1', code: 'SVC_A', name: 'Service A', nameTranslations: null, icon: null, color: null },
};

const centerRow = {
  id: 'c1',
  code: 'CTR_A',
  name: 'Center A',
  nameTranslations: null,
  icon: 'icon-a',
  color: '#fff',
  services: [svcA],
};

const activityRow = {
  id: 'act1',
  code: 'ACT_A',
  name: 'Activity A',
  nameTranslations: null,
  icon: null,
  color: null,
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(assertBeneficiaryAccess).mockResolvedValue({ id: 'b1', officeId: 'off1' } as never);
});

// ── listAvailableCentersService ───────────────────────────────────────────────

import { listAvailableCentersService, listCenterActivitiesService, listCenterActivitiesByCenterService } from './center-catalog.service';

describe('listAvailableCentersService', () => {
  it('returns centers linked to the beneficiary office with their services', async () => {
    const prisma = makePrisma();
    prisma.beneficiary.findFirst.mockResolvedValue({ id: 'b1', officeId: 'off1' });
    prisma.office_center.findMany.mockResolvedValue([{ centerId: 'c1' }]);
    prisma.center.findMany.mockResolvedValue([centerRow]);

    const ctx = makeCtx(prisma);
    const result = await listAvailableCentersService(ctx as never, 'b1');

    expect(assertBeneficiaryAccess).toHaveBeenCalledWith(ctx, 'b1', 'read');
    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({ id: 'c1', name: 'Center A' });
    expect(result[0]?.services).toHaveLength(1);
    expect(result[0]?.services[0]).toMatchObject({ id: 'svc1', code: 'SVC_A' });
  });

  it('returns [] when beneficiary has no office', async () => {
    const prisma = makePrisma();
    prisma.beneficiary.findFirst.mockResolvedValue({ id: 'b1', officeId: null });

    const ctx = makeCtx(prisma);
    const result = await listAvailableCentersService(ctx as never, 'b1');

    expect(result).toEqual([]);
    expect(prisma.office_center.findMany).not.toHaveBeenCalled();
  });

  it('returns [] when beneficiary record has no officeId field', async () => {
    const prisma = makePrisma();
    prisma.beneficiary.findFirst.mockResolvedValue(null);

    const ctx = makeCtx(prisma);
    const result = await listAvailableCentersService(ctx as never, 'b1');

    expect(result).toEqual([]);
  });
});

// ── listCenterActivitiesService ───────────────────────────────────────────────

describe('listCenterActivitiesService', () => {
  it('returns de-duped activities for the enrollment center', async () => {
    const prisma = makePrisma();
    // enrollment resolves to center c1
    prisma.center_enrollment.findFirst.mockResolvedValue({ id: 'e1', beneficiaryId: 'b1', centerId: 'c1' });
    // center has two services, both linking to the same activity (de-dup test)
    prisma.center_service.findMany.mockResolvedValue([{ serviceId: 'svc1' }, { serviceId: 'svc2' }]);
    prisma.service_activity.findMany.mockResolvedValue([
      { serviceId: 'svc1', activity: { ...activityRow } },
      { serviceId: 'svc2', activity: { ...activityRow } }, // same activityId → de-dup
    ]);

    const ctx = makeCtx(prisma);
    const result = await listCenterActivitiesService(ctx as never, 'b1', 'e1');

    expect(assertBeneficiaryAccess).toHaveBeenCalledWith(ctx, 'b1', 'read');
    // De-duped: only 1 activity despite 2 service_activity records with same activityId
    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({ id: 'act1', code: 'ACT_A', serviceId: 'svc1' });
  });

  it('returns distinct activities when two services have different activities', async () => {
    const prisma = makePrisma();
    prisma.center_enrollment.findFirst.mockResolvedValue({ id: 'e1', beneficiaryId: 'b1', centerId: 'c1' });
    prisma.center_service.findMany.mockResolvedValue([{ serviceId: 'svc1' }, { serviceId: 'svc2' }]);
    prisma.service_activity.findMany.mockResolvedValue([
      { serviceId: 'svc1', activity: { id: 'act1', code: 'ACT_A', name: 'A', nameTranslations: null, icon: null, color: null } },
      { serviceId: 'svc2', activity: { id: 'act2', code: 'ACT_B', name: 'B', nameTranslations: null, icon: null, color: null } },
    ]);

    const ctx = makeCtx(prisma);
    const result = await listCenterActivitiesService(ctx as never, 'b1', 'e1');

    expect(result).toHaveLength(2);
  });

  it('throws NotFoundError when enrollment does not belong to beneficiary', async () => {
    const prisma = makePrisma();
    prisma.center_enrollment.findFirst.mockResolvedValue(null);

    const ctx = makeCtx(prisma);
    await expect(listCenterActivitiesService(ctx as never, 'b1', 'e_other')).rejects.toThrow('enrollment_not_found');
  });
});

// ── listCenterActivitiesByCenterService ──────────────────────────────────────

describe('listCenterActivitiesByCenterService', () => {
  it('returns de-duped activities for a center linked to the beneficiary office', async () => {
    const prisma = makePrisma();
    // beneficiary has officeId 'off1'
    prisma.beneficiary.findFirst.mockResolvedValue({ id: 'b1', officeId: 'off1' });
    // center 'c1' is linked to office 'off1'
    prisma.office_center.findMany.mockResolvedValue([{ centerId: 'c1' }]);
    // center has one service
    prisma.center_service.findMany.mockResolvedValue([{ serviceId: 'svc1' }]);
    // service has two entries for the same activity (de-dup test)
    prisma.service_activity.findMany.mockResolvedValue([
      { serviceId: 'svc1', activity: { ...activityRow } },
      { serviceId: 'svc1', activity: { ...activityRow } }, // duplicate
    ]);

    const ctx = makeCtx(prisma);
    const result = await listCenterActivitiesByCenterService(ctx as never, 'b1', 'c1');

    expect(assertBeneficiaryAccess).toHaveBeenCalledWith(ctx, 'b1', 'read');
    expect(prisma.office_center.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ officeId: 'off1', softDelete: false, status: true }),
      }),
    );
    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({ id: 'act1', code: 'ACT_A' });
  });

  it('throws NotFoundError when center is not linked to the beneficiary office', async () => {
    const prisma = makePrisma();
    prisma.beneficiary.findFirst.mockResolvedValue({ id: 'b1', officeId: 'off1' });
    // The office_center check: 'c_other' is NOT in the links for 'off1'
    prisma.office_center.findMany.mockResolvedValue([{ centerId: 'c1' }]);

    const ctx = makeCtx(prisma);
    // centerId 'c_other' is not in the office's center list → NotFound
    await expect(listCenterActivitiesByCenterService(ctx as never, 'b1', 'c_other')).rejects.toThrow();
  });

  it('returns [] when beneficiary has no office', async () => {
    const prisma = makePrisma();
    prisma.beneficiary.findFirst.mockResolvedValue({ id: 'b1', officeId: null });

    const ctx = makeCtx(prisma);
    const result = await listCenterActivitiesByCenterService(ctx as never, 'b1', 'c1');
    expect(result).toEqual([]);
  });

  it('returns [] when center has no active services', async () => {
    const prisma = makePrisma();
    prisma.beneficiary.findFirst.mockResolvedValue({ id: 'b1', officeId: 'off1' });
    prisma.office_center.findMany.mockResolvedValue([{ centerId: 'c1' }]);
    prisma.center_service.findMany.mockResolvedValue([]);

    const ctx = makeCtx(prisma);
    const result = await listCenterActivitiesByCenterService(ctx as never, 'b1', 'c1');
    expect(result).toEqual([]);
  });
});
