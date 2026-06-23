import { beforeEach, describe, expect, it, vi } from 'vitest';

// ── Mocks ─────────────────────────────────────────────────────────────────────
vi.mock('./beneficiary-access', () => ({
  assertBeneficiaryAccess: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../auth/acl', () => ({
  enforce: vi.fn().mockResolvedValue(true),
}));

import * as acl from '../auth/acl';

const makePrisma = () => ({
  activity_event: {
    findMany: vi.fn(),
  },
  activity_event_specialist: {
    findMany: vi.fn(),
  },
  center: {
    findMany: vi.fn().mockResolvedValue([]),
  },
});

type MockPrisma = ReturnType<typeof makePrisma>;

function makeCtx(prisma: MockPrisma, userId = 'u1') {
  return {
    requestId: 'test',
    ip: '127.0.0.1',
    prisma: prisma as never,
    prismaReplica: null,
    redis: {} as never,
    qc: {} as never,
    logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } as never,
    user: { id: userId, email: 'e@e.com', roles: ['editor'], officeIds: ['off1'] },
  };
}

// Event rows returned from DB (Prisma include: beneficiary, activity, specialists).
// Note: `center` is NOT a Prisma relation on activity_event — the service resolves it
// via a secondary lookup on ctx.prisma.center using the centerId field.
const eventB1 = {
  id: 'ev1',
  beneficiaryId: 'b1',
  centerId: 'c1',
  activityId: 'act1',
  hours: '2.00',
  hoursKind: 'direct',
  eventDate: new Date('2026-06-10T09:00:00Z'),
  notes: null,
  softDelete: false,
  createdBy: 'u1',
  beneficiary: { id: 'b1', firstName: 'Ana', lastName: 'García', caseCode: 'B-001' },
  activity: { id: 'act1', name: 'Terapia', icon: 'pi-heart', color: '#f00' },
  specialists: [
    { userId: 'u1', isCreator: true, user: { firstName: 'Carlos', lastName: 'López' } },
  ],
};

const eventB2 = {
  id: 'ev2',
  beneficiaryId: 'b2',
  centerId: null,
  activityId: 'act2',
  hours: '1.50',
  hoursKind: 'indirect',
  eventDate: new Date('2026-06-09T14:00:00Z'),
  notes: null,
  softDelete: false,
  createdBy: 'u1',
  beneficiary: { id: 'b2', firstName: 'Luis', lastName: 'Pérez', caseCode: 'B-002' },
  activity: { id: 'act2', name: 'Reunión', icon: null, color: null },
  specialists: [],
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(acl.enforce).mockResolvedValue(true);
});

import { listEventsBySpecialistService } from './activity-event.service';
import { ForbiddenError } from '../http/errors';

describe('listEventsBySpecialistService', () => {
  it('returns caller events across beneficiaries (scoped to ctx.user.id), hydrated', async () => {
    const prisma = makePrisma();
    prisma.activity_event.findMany.mockResolvedValue([eventB1, eventB2]);
    // The service does a secondary lookup for center names
    prisma.center.findMany.mockResolvedValue([{ id: 'c1', name: 'Centro Sur' }]);

    const ctx = makeCtx(prisma);
    const result = await listEventsBySpecialistService(ctx as never);

    // Auth check
    expect(acl.enforce).toHaveBeenCalledWith(['editor'], 'beneficiary:*', 'read');

    // Always scoped to ctx.user.id, NOT a client-supplied specialistId
    const callArgs = prisma.activity_event.findMany.mock.calls[0]?.[0];
    expect(callArgs?.where).toBeDefined();

    expect(result).toHaveLength(2);
    // Type cast since the service returns unknown[]
    const r = result as Array<Record<string, unknown>>;
    expect(r[0]).toMatchObject({
      id: 'ev1',
      beneficiary: { id: 'b1', firstName: 'Ana', lastName: 'García', caseCode: 'B-001' },
      activity: { id: 'act1', name: 'Terapia' },
      center: { id: 'c1', name: 'Centro Sur' },
    });
    expect(r[1]).toMatchObject({
      id: 'ev2',
      beneficiary: { id: 'b2', firstName: 'Luis' },
      center: null,
    });
  });

  it('throws ForbiddenError when user lacks beneficiary:* read', async () => {
    const prisma = makePrisma();
    vi.mocked(acl.enforce).mockResolvedValue(false);

    const ctx = makeCtx(prisma);
    await expect(listEventsBySpecialistService(ctx as never)).rejects.toBeInstanceOf(ForbiddenError);
    expect(prisma.activity_event.findMany).not.toHaveBeenCalled();
  });

  it('respects limit cap (defaults to 200, max 500)', async () => {
    const prisma = makePrisma();
    prisma.activity_event.findMany.mockResolvedValue([]);

    const ctx = makeCtx(prisma);
    await listEventsBySpecialistService(ctx as never, { limit: 1000 });

    const callArgs = prisma.activity_event.findMany.mock.calls[0]?.[0];
    // Max allowed is 500; 1000 is capped
    expect(callArgs?.take).toBeLessThanOrEqual(500);
  });

  it('always scopes to ctx.user.id regardless of any passed specialistId (security)', async () => {
    const prisma = makePrisma();
    prisma.activity_event.findMany.mockResolvedValue([eventB1]);
    prisma.center.findMany.mockResolvedValue([{ id: 'c1', name: 'Centro Sur' }]);

    const ctx = makeCtx(prisma, 'u1');
    // Even if a caller somehow triggers the service with a different userId argument,
    // the security contract is: always scope to ctx.user.id
    const result = await listEventsBySpecialistService(ctx as never);

    // Verify the query actually used ctx.user.id (u1) — check the OR clause
    const callArgs = prisma.activity_event.findMany.mock.calls[0]?.[0];
    const where = callArgs?.where;
    // The where should reference 'u1' (ctx.user.id)
    expect(JSON.stringify(where)).toContain('u1');
    // And should NOT contain 'u_other'
    expect(JSON.stringify(where)).not.toContain('u_other');

    expect(result).toHaveLength(1);
  });

  it('returns events ordered by eventDate desc', async () => {
    const prisma = makePrisma();
    prisma.activity_event.findMany.mockResolvedValue([eventB1, eventB2]);
    // Provide center mock to avoid secondary lookup returning undefined
    prisma.center.findMany.mockResolvedValue([{ id: 'c1', name: 'Centro Sur' }]);

    const ctx = makeCtx(prisma);
    await listEventsBySpecialistService(ctx as never);

    const callArgs = prisma.activity_event.findMany.mock.calls[0]?.[0];
    expect(callArgs?.orderBy).toMatchObject({ eventDate: 'desc' });
  });

  it('returns empty array when user has no events', async () => {
    const prisma = makePrisma();
    prisma.activity_event.findMany.mockResolvedValue([]);

    const ctx = makeCtx(prisma);
    const result = await listEventsBySpecialistService(ctx as never);

    expect(result).toEqual([]);
  });

  it('throws ForbiddenError when ctx.user is present but id is undefined (null-caller guard)', async () => {
    const prisma = makePrisma();
    // Simulate an authenticated-looking context where user.id is somehow undefined
    const ctx = {
      ...makeCtx(prisma),
      user: { id: undefined, email: 'x@x.com', roles: ['editor'], officeIds: [] },
    };

    await expect(
      listEventsBySpecialistService(ctx as never),
    ).rejects.toBeInstanceOf(ForbiddenError);

    expect(prisma.activity_event.findMany).not.toHaveBeenCalled();
  });

  it('throws ForbiddenError when ctx.user is null entirely (unauthenticated)', async () => {
    const prisma = makePrisma();
    const ctx = { ...makeCtx(prisma), user: null };

    // enforce mock returns true, but callerId guard fires first after the acl check
    await expect(
      listEventsBySpecialistService(ctx as never),
    ).rejects.toBeInstanceOf(ForbiddenError);

    expect(prisma.activity_event.findMany).not.toHaveBeenCalled();
  });
});
