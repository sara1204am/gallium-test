import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { DashboardDTO } from '@ga10/shared';
import * as repo from '../repositories/dashboard.repository';

vi.mock('../repositories/dashboard.repository', () => ({
  listByUser: vi.fn(),
  countByUser: vi.fn(),
  findOwned: vi.fn(),
  create: vi.fn(),
  patch: vi.fn(),
  softDeleteById: vi.fn(),
  reorder: vi.fn(),
  duplicate: vi.fn(),
}));

import {
  listDashboards,
  getDashboard,
  createDashboard,
  updateDashboard,
  deleteDashboard,
  reorderDashboards,
  duplicateDashboard,
} from './dashboard.service';
import { BadRequestError, NotFoundError } from '../http/errors';

const ctx = {
  requestId: 'r1',
  ip: '127.0.0.1',
  prisma: {} as never,
  prismaReplica: null,
  redis: {} as never,
  qc: {} as never,
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), child: () => ({ info: vi.fn() }) } as never,
  user: { id: 'u1', email: 'a@b.com', roles: ['user'], officeIds: [] },
};

const USER = 'u1';

function makeDashboard(over: Partial<DashboardDTO> = {}): DashboardDTO {
  return {
    id: 'd1',
    name: 'Overview',
    icon: 'pi-home',
    isDefault: true,
    sortOrder: 0,
    config: { columns: 3, density: 'comfortable' },
    layout: [],
    createdAt: new Date().toISOString(),
    updatedAt: Date.now(),
    ...over,
  };
}

beforeEach(() => {
  for (const fn of Object.values(repo)) {
    if (typeof fn === 'function') vi.mocked(fn as ReturnType<typeof vi.fn>).mockReset();
  }
});

describe('dashboard.service', () => {
  describe('listDashboards', () => {
    it('auto-provisions the default Overview dashboard when the user has none', async () => {
      vi.mocked(repo.countByUser).mockResolvedValue(0 as never);
      vi.mocked(repo.create).mockResolvedValue(makeDashboard() as never);
      vi.mocked(repo.listByUser).mockResolvedValue([makeDashboard()] as never);

      const result = await listDashboards(ctx, USER);

      expect(repo.create).toHaveBeenCalledTimes(1);
      const createArg = vi.mocked(repo.create).mock.calls[0]?.[2];
      expect(createArg).toMatchObject({
        name: 'Overview',
        isDefault: true,
        sortOrder: 0,
        config: { columns: 3, density: 'comfortable' },
      });
      // Seeds are materialized into instances with minted uuid ids + empty config.
      expect(createArg?.layout.length).toBeGreaterThan(0);
      for (const w of createArg?.layout ?? []) {
        expect(typeof w.id).toBe('string');
        expect(w.id.length).toBeGreaterThan(0);
        expect(w.config).toEqual({});
      }
      expect(result).toHaveLength(1);
    });

    it('does not auto-provision when the user already has dashboards', async () => {
      vi.mocked(repo.countByUser).mockResolvedValue(2 as never);
      vi.mocked(repo.listByUser).mockResolvedValue([makeDashboard(), makeDashboard({ id: 'd2' })] as never);

      const result = await listDashboards(ctx, USER);

      expect(repo.create).not.toHaveBeenCalled();
      expect(result).toHaveLength(2);
    });
  });

  describe('getDashboard (IDOR guard)', () => {
    it('throws NotFoundError when findOwned returns null (not owned / missing)', async () => {
      vi.mocked(repo.findOwned).mockResolvedValue(null as never);
      await expect(getDashboard(ctx, USER, 'foreign-id')).rejects.toBeInstanceOf(NotFoundError);
    });

    it('returns the dashboard when owned', async () => {
      vi.mocked(repo.findOwned).mockResolvedValue(makeDashboard({ id: 'd9' }) as never);
      await expect(getDashboard(ctx, USER, 'd9')).resolves.toMatchObject({ id: 'd9' });
    });
  });

  describe('createDashboard', () => {
    it('builds a non-default dashboard from the summary template with sortOrder = count', async () => {
      vi.mocked(repo.countByUser).mockResolvedValue(3 as never);
      vi.mocked(repo.create).mockResolvedValue(makeDashboard({ isDefault: false }) as never);

      await createDashboard(ctx, USER, { name: 'My board', template: 'summary' });

      const createArg = vi.mocked(repo.create).mock.calls[0]?.[2];
      expect(createArg).toMatchObject({ name: 'My board', isDefault: false, sortOrder: 3 });
      expect(createArg?.layout.length).toBeGreaterThan(0);
    });

    it('builds an empty layout for the blank template', async () => {
      vi.mocked(repo.countByUser).mockResolvedValue(0 as never);
      vi.mocked(repo.create).mockResolvedValue(makeDashboard({ isDefault: false }) as never);

      await createDashboard(ctx, USER, { name: 'Empty', template: 'blank' });

      expect(vi.mocked(repo.create).mock.calls[0]?.[2].layout).toEqual([]);
    });
  });

  describe('updateDashboard', () => {
    it('throws NotFoundError when the row is not owned (patch returns null)', async () => {
      vi.mocked(repo.patch).mockResolvedValue(null as never);
      await expect(updateDashboard(ctx, USER, 'foreign', { name: 'x' })).rejects.toBeInstanceOf(
        NotFoundError,
      );
    });

    it('returns the updated dashboard on success', async () => {
      vi.mocked(repo.patch).mockResolvedValue(makeDashboard({ name: 'Renamed' }) as never);
      await expect(updateDashboard(ctx, USER, 'd1', { name: 'Renamed' })).resolves.toMatchObject({
        name: 'Renamed',
      });
    });
  });

  describe('deleteDashboard', () => {
    it('throws BadRequestError when deleting the default dashboard', async () => {
      vi.mocked(repo.findOwned).mockResolvedValue(makeDashboard({ isDefault: true }) as never);
      await expect(deleteDashboard(ctx, USER, 'd1')).rejects.toBeInstanceOf(BadRequestError);
      expect(repo.softDeleteById).not.toHaveBeenCalled();
    });

    it('throws NotFoundError when the dashboard is not owned', async () => {
      vi.mocked(repo.findOwned).mockResolvedValue(null as never);
      await expect(deleteDashboard(ctx, USER, 'foreign')).rejects.toBeInstanceOf(NotFoundError);
    });

    it('soft-deletes a non-default owned dashboard', async () => {
      vi.mocked(repo.findOwned).mockResolvedValue(makeDashboard({ isDefault: false }) as never);
      vi.mocked(repo.softDeleteById).mockResolvedValue(1 as never);
      await expect(deleteDashboard(ctx, USER, 'd2')).resolves.toEqual({ ok: true });
      expect(repo.softDeleteById).toHaveBeenCalledWith(ctx.prisma, USER, 'd2');
    });
  });

  describe('reorderDashboards', () => {
    it('delegates the ordered ids to the repository', async () => {
      vi.mocked(repo.reorder).mockResolvedValue(undefined as never);
      const ids = ['d3', 'd1', 'd2'];
      await expect(reorderDashboards(ctx, USER, ids)).resolves.toEqual({ ok: true });
      expect(repo.reorder).toHaveBeenCalledWith(ctx.prisma, USER, ids);
    });
  });

  describe('duplicateDashboard', () => {
    it('returns the duplicated dashboard with the "(copy)" name from the repo', async () => {
      vi.mocked(repo.duplicate).mockResolvedValue(
        makeDashboard({ id: 'd-copy', name: 'Overview (copy)', isDefault: false }) as never,
      );
      const result = await duplicateDashboard(ctx, USER, 'd1');
      expect(result).toMatchObject({ name: 'Overview (copy)', isDefault: false });
    });

    it('throws NotFoundError when the source is not owned', async () => {
      vi.mocked(repo.duplicate).mockResolvedValue(null as never);
      await expect(duplicateDashboard(ctx, USER, 'foreign')).rejects.toBeInstanceOf(NotFoundError);
    });
  });
});
