import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as acl from '../auth/acl';

vi.mock('../auth/acl', () => ({ enforce: vi.fn() }));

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
  prismaMock.user_office.findMany.mockReset();
});

describe('listAssignableWorkersService', () => {
  it('throws ForbiddenError when caller lacks beneficiary:* write permission', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(false);

    await expect(listAssignableWorkersService(makeCtx(), 'office-1')).rejects.toBeInstanceOf(
      ForbiddenError,
    );

    expect(acl.enforce).toHaveBeenCalledWith(['admin'], 'beneficiary:*', 'write');
  });

  it('maps firstName + lastName to name for an allowed caller', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);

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
});
