import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as acl from '../auth/acl';
import { activitiesByCenterService } from './org-picker.service';

vi.mock('../auth/acl', () => ({ enforce: vi.fn() }));

function makeCtx(prisma: unknown) {
  return {
    requestId: 'r1',
    ip: '1',
    prisma,
    prismaReplica: null,
    redis: {} as never,
    qc: {} as never,
    logger: { info: vi.fn() } as never,
    user: { id: 'u1', email: 'a@b', roles: ['admin'], officeIds: [] },
  } as never;
}

beforeEach(() => vi.mocked(acl.enforce).mockReset().mockResolvedValue(true));

describe('activitiesByCenterService', () => {
  it('dedups activities reachable via multiple services and resolves uiLang label', async () => {
    const prisma = {
      center_service: {
        findMany: vi.fn().mockResolvedValue([
          { serviceId: 's1', sortOrder: 0 },
          { serviceId: 's2', sortOrder: 1 },
        ]),
      },
      service_activity: {
        findMany: vi.fn().mockResolvedValue([
          { serviceId: 's1', activityId: 'a1', sortOrder: 0 },
          { serviceId: 's2', activityId: 'a1', sortOrder: 5 }, // duplicada
        ]),
      },
      activity: {
        findMany: vi.fn().mockResolvedValue([
          { id: 'a1', code: 'ACT1', name: 'Base', nameTranslations: { es: 'Actividad' }, icon: null, color: null },
        ]),
      },
      service: {
        findMany: vi.fn().mockResolvedValue([
          { id: 's1', code: 'SVC1', name: 'Svc', nameTranslations: { es: 'Servicio' }, icon: null, color: null },
        ]),
      },
    };
    const out = await activitiesByCenterService(makeCtx(prisma), 'c1', 'es');
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ activityId: 'a1', activityLabel: 'Actividad', serviceId: 's1' });
  });

  it('returns [] when center has no services', async () => {
    const prisma = {
      center_service: { findMany: vi.fn().mockResolvedValue([]) },
      service_activity: { findMany: vi.fn() },
      activity: { findMany: vi.fn() },
      service: { findMany: vi.fn() },
    };
    const out = await activitiesByCenterService(makeCtx(prisma), 'c1', 'es');
    expect(out).toEqual([]);
  });
});
