import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as acl from '../auth/acl';
import * as benefRepo from '../repositories/beneficiary.repository';
import * as alertSvc from './alert.service';
import type { RequestContext } from '../http/context';
import type { AlertCreateDto } from '../http/schemas/alert';
import { ForbiddenError, NotFoundError } from '../http/errors';

vi.mock('../auth/acl', () => ({ enforce: vi.fn() }));
vi.mock('../auth/office-scope', () => ({ resolveOfficeScope: vi.fn().mockResolvedValue(['o1']) }));
vi.mock('../repositories/beneficiary.repository', () => ({ findBeneficiaryById: vi.fn() }));
vi.mock('./alert.service', () => ({ createAlertService: vi.fn() }));

import {
  listBeneficiaryAlertsService,
  createBeneficiaryAlertService,
} from './beneficiary-alert.service';

const findMany = vi.fn();
const ctx = {
  prisma: { alert: { findMany: (...a: unknown[]) => findMany(...a) } },
  logger: { info: vi.fn(), warn: vi.fn() },
  user: { id: 'u1', roles: ['editor'], officeIds: ['o1'] },
} as unknown as RequestContext;

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(acl.enforce).mockResolvedValue(true);
  vi.mocked(benefRepo.findBeneficiaryById).mockResolvedValue({ id: 'b1' } as never);
});

describe('beneficiary-alert.service — listBeneficiaryAlertsService', () => {
  it('throws ForbiddenError when read denied', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(false);
    await expect(listBeneficiaryAlertsService(ctx, 'b1')).rejects.toBeInstanceOf(ForbiddenError);
  });

  it('throws NotFoundError for a cross-tenant beneficiary id', async () => {
    vi.mocked(benefRepo.findBeneficiaryById).mockResolvedValue(null);
    await expect(listBeneficiaryAlertsService(ctx, 'b1')).rejects.toBeInstanceOf(NotFoundError);
  });

  it('queries beneficiary-bound alerts and maps the DTO (scheduledAt + recipientCount)', async () => {
    findMany.mockResolvedValue([
      {
        id: 'al-1',
        title: 'Heads up',
        content: 'Body',
        priority: 2,
        type: 1,
        scheduledAt: new Date('2026-02-01T00:00:00Z'),
        sent: false,
        createdAt: new Date('2026-01-01T00:00:00Z'),
        _count: { recipients: 4 },
      },
      {
        id: 'al-2',
        title: 'No schedule',
        content: 'x',
        priority: 1,
        type: 0,
        scheduledAt: null,
        sent: true,
        createdAt: new Date('2026-01-02T00:00:00Z'),
        _count: { recipients: 0 },
      },
    ]);

    const out = await listBeneficiaryAlertsService(ctx, 'b1');
    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { entityModel: 'beneficiary', entityId: 'b1', softDelete: false },
      }),
    );
    expect(out[0]).toMatchObject({
      id: 'al-1',
      scheduledAt: '2026-02-01T00:00:00.000Z',
      recipientCount: 4,
      createdAt: '2026-01-01T00:00:00.000Z',
    });
    expect(out[1]?.scheduledAt).toBeNull();
    expect(out[1]?.recipientCount).toBe(0);
  });
});

describe('beneficiary-alert.service — createBeneficiaryAlertService', () => {
  const input = { title: 't', content: 'c' } as unknown as AlertCreateDto;

  it('throws ForbiddenError when write denied', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(false);
    await expect(createBeneficiaryAlertService(ctx, 'b1', input, 'u1')).rejects.toBeInstanceOf(ForbiddenError);
  });

  it('forces the beneficiary entity binding regardless of client input', async () => {
    vi.mocked(alertSvc.createAlertService).mockResolvedValue({ id: 'al-9' } as never);
    const out = await createBeneficiaryAlertService(
      ctx,
      'b1',
      { ...input, entityModel: 'evil', entityId: 'someone-else' } as unknown as AlertCreateDto,
      'u1',
    );
    expect(out).toEqual({ id: 'al-9' });
    expect(alertSvc.createAlertService).toHaveBeenCalledWith(
      ctx,
      expect.objectContaining({ entityModel: 'beneficiary', entityId: 'b1' }),
      'u1',
    );
  });
});
