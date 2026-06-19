import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as acl from '../auth/acl';
import * as officeScope from '../auth/office-scope';

vi.mock('../auth/acl', () => ({ enforce: vi.fn() }));
vi.mock('../auth/office-scope', () => ({ resolveOfficeScope: vi.fn() }));

import { listAssignableWorkersService } from './assignable-workers.service';
import { ForbiddenError } from '../http/errors';

const loggerMock = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), child: () => loggerMock };

function makeCtx(overrides?: Partial<typeof baseCtx>) {
  return { ...baseCtx, ...overrides };
}

const prismaMock = {
  user_office: {
    findMany: vi.fn(),
  },
};

const baseCtx = {
  requestId: 'r1',
  ip: '127.0.0.1',
  prisma: prismaMock as never,
  prismaReplica: null,
  redis: {} as never,
  qc: {} as never,
  logger: loggerMock as never,
  user: { id: 'u1', email: 'admin@test.com', roles: ['admin'], officeIds: ['o1'] },
};

beforeEach(() => {
  vi.mocked(acl.enforce).mockReset();
  vi.mocked(officeScope.resolveOfficeScope).mockReset();
  prismaMock.user_office.findMany.mockReset();
});

describe('listAssignableWorkersService', () => {
  it('throws ForbiddenError when caller lacks beneficiary:* write permission', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(false);
    // resolveOfficeScope should not be called when the write check fails
    vi.mocked(officeScope.resolveOfficeScope).mockResolvedValue(['o1']);

    await expect(listAssignableWorkersService(makeCtx(), 'office-1')).rejects.toBeInstanceOf(
      ForbiddenError,
    );

    expect(acl.enforce).toHaveBeenCalledWith(['admin'], 'beneficiary:*', 'write');
  });

  it('maps firstName + lastName to name for an allowed caller', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    // Scoped caller: office-1 is in scope
    vi.mocked(officeScope.resolveOfficeScope).mockResolvedValue(['office-1']);

    prismaMock.user_office.findMany.mockResolvedValue([
      {
        user: {
          id: 'worker-1',
          firstName: 'Ana',
          lastName: 'García',
          username: 'ana.garcia',
        },
      },
      {
        user: {
          id: 'worker-2',
          firstName: 'Luis',
          lastName: 'Pérez',
          username: 'luis.perez',
        },
      },
    ]);

    const result = await listAssignableWorkersService(makeCtx(), 'office-1');

    expect(result).toEqual([
      { id: 'worker-1', name: 'Ana García' },
      { id: 'worker-2', name: 'Luis Pérez' },
    ]);
  });

  it('falls back to username when firstName and lastName are both absent', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(officeScope.resolveOfficeScope).mockResolvedValue(['office-1']);

    prismaMock.user_office.findMany.mockResolvedValue([
      {
        user: {
          id: 'worker-3',
          firstName: null,
          lastName: null,
          username: 'fallback.user',
        },
      },
    ]);

    const result = await listAssignableWorkersService(makeCtx(), 'office-1');

    expect(result).toEqual([{ id: 'worker-3', name: 'fallback.user' }]);
  });

  it('throws ForbiddenError when a scoped caller requests an office outside their scope', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    // resolveOfficeScope returns a finite set that does NOT include 'other-office'
    vi.mocked(officeScope.resolveOfficeScope).mockResolvedValue(['o1', 'o2']);

    await expect(
      listAssignableWorkersService(makeCtx(), 'other-office'),
    ).rejects.toBeInstanceOf(ForbiddenError);

    // No DB query should have been made
    expect(prismaMock.user_office.findMany).not.toHaveBeenCalled();
  });

  it('allows an admin caller (scope=undefined) to query any officeId', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    // resolveOfficeScope returns undefined for admins (cross-office access)
    vi.mocked(officeScope.resolveOfficeScope).mockResolvedValue(undefined);

    prismaMock.user_office.findMany.mockResolvedValue([]);

    // Admin queries an office not in their officeIds array — must succeed
    const result = await listAssignableWorkersService(makeCtx(), 'any-office');

    expect(result).toEqual([]);
    expect(prismaMock.user_office.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: expect.objectContaining({ officeId: 'any-office' }) }),
    );
  });

  it('caps the findMany result to 500 records', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(officeScope.resolveOfficeScope).mockResolvedValue(['office-1']);
    prismaMock.user_office.findMany.mockResolvedValue([]);

    await listAssignableWorkersService(makeCtx(), 'office-1');

    const callArgs = prismaMock.user_office.findMany.mock.calls[0]?.[0];
    expect(callArgs?.take).toBe(500);
  });
});
