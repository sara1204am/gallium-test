/**
 * Coverage-gap tests for org-link.service.ts. The existing
 * `org-link.service.test.ts` covers only `attachCenterServiceService`'s four
 * branches. This file fills the remaining exported functions:
 *  - list / toggle / reorder for center↔service
 *  - service↔activity (different LinkDef + resource)
 *  - office↔center (office existence guard + auth)
 * and the `requireRead` no-user / denied branches.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as acl from '../auth/acl';
import * as repo from '../repositories/org-link.repository';

vi.mock('../auth/acl', () => ({ enforce: vi.fn() }));
vi.mock('../repositories/org-link.repository', () => ({
  findExisting: vi.fn(),
  nextSortOrder: vi.fn(),
  reactivate: vi.fn(),
  createLink: vi.fn(),
  findByParent: vi.fn(),
  toggle: vi.fn(),
  reorder: vi.fn(),
}));

import {
  listCenterServicesService,
  toggleCenterServiceService,
  reorderCenterServicesService,
  attachServiceActivityService,
  listServiceActivitiesService,
  toggleServiceActivityService,
  reorderServiceActivitiesService,
  attachOfficeCenterService,
  listOfficeCentersService,
  toggleOfficeCenterService,
  reorderOfficeCentersService,
} from './org-link.service';
import type { RequestContext } from '../http/context';
import { ForbiddenError, NotFoundError } from '../http/errors';

const officeFindFirst = vi.fn();

const ctx = {
  requestId: 'r1',
  ip: '127.0.0.1',
  prisma: { office: { findFirst: officeFindFirst } },
  prismaReplica: null,
  redis: {},
  qc: {},
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
  user: { id: 'u1', email: 'a@b.com', roles: ['admin'], officeIds: ['o1'] },
} as unknown as RequestContext;

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(acl.enforce).mockResolvedValue(true);
});

describe('center↔service: list / toggle / reorder', () => {
  it('listCenterServicesService requires read and delegates to findByParent', async () => {
    vi.mocked(repo.findByParent).mockResolvedValue([{ id: 'l1' }] as never);
    await expect(listCenterServicesService(ctx, 'c1')).resolves.toEqual([{ id: 'l1' }]);
    expect(acl.enforce).toHaveBeenCalledWith(['admin'], 'center:*', 'read');
    expect(repo.findByParent).toHaveBeenCalledWith(
      ctx.prisma,
      expect.objectContaining({ delegate: 'center_service' }),
      'c1',
    );
  });

  it('listCenterServicesService throws read_denied when read is denied', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(false);
    await expect(listCenterServicesService(ctx, 'c1')).rejects.toMatchObject({
      constructor: ForbiddenError,
      code: 'org_link_read_denied',
    });
  });

  it('requireRead throws ForbiddenError when there is no user', async () => {
    const noUser = { ...ctx, user: undefined } as RequestContext;
    await expect(listCenterServicesService(noUser, 'c1')).rejects.toBeInstanceOf(ForbiddenError);
  });

  it('toggleCenterServiceService requires write and forwards the enabled flag', async () => {
    vi.mocked(repo.toggle).mockResolvedValue({ id: 'l1' } as never);
    await toggleCenterServiceService(ctx, 'l1', false);
    expect(repo.toggle).toHaveBeenCalledWith(
      ctx.prisma,
      expect.objectContaining({ delegate: 'center_service' }),
      'l1',
      false,
    );
  });

  it('reorderCenterServicesService requires write and forwards items', async () => {
    vi.mocked(repo.reorder).mockResolvedValue(undefined as never);
    const items = [{ id: 'l1', sortOrder: 1 }];
    await reorderCenterServicesService(ctx, items);
    expect(repo.reorder).toHaveBeenCalledWith(
      ctx.prisma,
      expect.objectContaining({ delegate: 'center_service' }),
      items,
    );
  });
});

describe('service↔activity uses the service:* resource + SERVICE_ACTIVITY def', () => {
  it('attachServiceActivityService creates with the SERVICE_ACTIVITY def', async () => {
    vi.mocked(repo.findExisting).mockResolvedValue(null);
    vi.mocked(repo.nextSortOrder).mockResolvedValue(0);
    vi.mocked(repo.createLink).mockResolvedValue({ id: 'sa1' } as never);
    await attachServiceActivityService(ctx, 's1', 'a1');
    expect(repo.createLink).toHaveBeenCalledWith(
      ctx.prisma,
      expect.objectContaining({ delegate: 'service_activity', parentKey: 'serviceId', childKey: 'activityId' }),
      's1',
      'a1',
      0,
    );
  });

  it('listServiceActivitiesService enforces service:* read', async () => {
    vi.mocked(repo.findByParent).mockResolvedValue([] as never);
    await listServiceActivitiesService(ctx, 's1');
    expect(acl.enforce).toHaveBeenCalledWith(['admin'], 'service:*', 'read');
  });

  it('toggle / reorder forward the SERVICE_ACTIVITY def', async () => {
    vi.mocked(repo.toggle).mockResolvedValue({ id: 'l1' } as never);
    vi.mocked(repo.reorder).mockResolvedValue(undefined as never);
    await toggleServiceActivityService(ctx, 'l1', true);
    await reorderServiceActivitiesService(ctx, [{ id: 'l1', sortOrder: 2 }]);
    expect(repo.toggle).toHaveBeenCalledWith(
      ctx.prisma,
      expect.objectContaining({ delegate: 'service_activity' }),
      'l1',
      true,
    );
    expect(repo.reorder).toHaveBeenCalledWith(
      ctx.prisma,
      expect.objectContaining({ delegate: 'service_activity' }),
      [{ id: 'l1', sortOrder: 2 }],
    );
  });
});

describe('office↔center — office existence guard', () => {
  it('throws NotFoundError when the office does not exist (or is soft-deleted)', async () => {
    officeFindFirst.mockResolvedValue(null);
    await expect(attachOfficeCenterService(ctx, 'c1', 'missing-office')).rejects.toMatchObject({
      constructor: NotFoundError,
      code: 'office_not_found',
    });
    expect(repo.createLink).not.toHaveBeenCalled();
  });

  it('attaches via the OFFICE_CENTER def when the office exists', async () => {
    officeFindFirst.mockResolvedValue({ id: 'o9' });
    vi.mocked(repo.findExisting).mockResolvedValue(null);
    vi.mocked(repo.nextSortOrder).mockResolvedValue(0);
    vi.mocked(repo.createLink).mockResolvedValue({ id: 'oc1' } as never);

    await expect(attachOfficeCenterService(ctx, 'c1', 'o9')).resolves.toMatchObject({ id: 'oc1' });
    expect(officeFindFirst).toHaveBeenCalledWith({
      where: { id: 'o9', softDelete: false },
      select: { id: true },
    });
    expect(repo.createLink).toHaveBeenCalledWith(
      ctx.prisma,
      expect.objectContaining({ delegate: 'office_center', parentKey: 'centerId', childKey: 'officeId' }),
      'c1',
      'o9',
      0,
    );
  });

  it('throws ForbiddenError (before any office lookup) when write is denied', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(false);
    await expect(attachOfficeCenterService(ctx, 'c1', 'o9')).rejects.toBeInstanceOf(ForbiddenError);
    expect(officeFindFirst).not.toHaveBeenCalled();
  });

  it('list / toggle / reorder forward the OFFICE_CENTER def', async () => {
    vi.mocked(repo.findByParent).mockResolvedValue([] as never);
    vi.mocked(repo.toggle).mockResolvedValue({ id: 'l1' } as never);
    vi.mocked(repo.reorder).mockResolvedValue(undefined as never);

    await listOfficeCentersService(ctx, 'c1');
    await toggleOfficeCenterService(ctx, 'l1', true);
    await reorderOfficeCentersService(ctx, [{ id: 'l1', sortOrder: 2 }]);

    expect(repo.findByParent).toHaveBeenCalledWith(
      ctx.prisma,
      expect.objectContaining({ delegate: 'office_center' }),
      'c1',
    );
    expect(repo.toggle).toHaveBeenCalledWith(
      ctx.prisma,
      expect.objectContaining({ delegate: 'office_center' }),
      'l1',
      true,
    );
    expect(repo.reorder).toHaveBeenCalledWith(
      ctx.prisma,
      expect.objectContaining({ delegate: 'office_center' }),
      [{ id: 'l1', sortOrder: 2 }],
    );
  });
});
