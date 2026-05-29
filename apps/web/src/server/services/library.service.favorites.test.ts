// Unit tests for the Library favorites + statistics service functions
// (`toggleFavorite`, `getStats`). Mirrors the mocked-repository pattern of
// `library.service.test.ts` but lives in a sibling file to avoid colliding with
// concurrent edits to that file.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as acl from '../auth/acl';
import * as repo from '../repositories/library.repository';

vi.mock('../auth/acl', () => ({ enforce: vi.fn() }));

vi.mock('../repositories/library.repository', () => ({
  findAllItems: vi.fn(),
  findItemById: vi.fn(),
  findItemByQuickLink: vi.fn(),
  createItem: vi.fn(),
  updateItem: vi.fn(),
  setStatus: vi.fn(),
  softDeleteItem: vi.fn(),
  incrementView: vi.fn(),
  incrementDownload: vi.fn(),
  logAccess: vi.fn(),
  confirmUploadFile: vi.fn(),
  findAttachmentsByEntity: vi.fn(),
  attachItem: vi.fn(),
  detachItem: vi.fn(),
  upsertProgress: vi.fn(),
  findProgress: vi.fn(),
  lastAccessedAt: vi.fn(),
  isFavorited: vi.fn(),
  addFavorite: vi.fn(),
  removeFavorite: vi.fn(),
  listFavoriteIds: vi.fn(),
  dailyAccessCounts: vi.fn(),
}));

vi.mock('../storage', () => ({
  storage: { presign: vi.fn(), exists: vi.fn(), delete: vi.fn() },
}));
vi.mock('../storage/multipart', () => ({ headObject: vi.fn(), getObjectRange: vi.fn() }));
vi.mock('../scan/magic-bytes', () => ({ validateMagicBytes: vi.fn() }));
vi.mock('../queues/library-scan.queue', () => ({
  libraryScanQueue: { add: vi.fn().mockResolvedValue(undefined) },
}));

import { getStats, toggleFavorite } from './library.service';
import { ForbiddenError, NotFoundError } from '../http/errors';
import type { DailyAccessCount } from '../repositories/library.repository';

const ctx = {
  requestId: 'r1',
  ip: '127.0.0.1',
  prisma: {} as never,
  prismaReplica: null,
  redis: {} as never,
  qc: {} as never,
  logger: { info: vi.fn(), error: vi.fn(), child: () => ({ info: vi.fn() }) } as never,
  user: { id: 'u1', email: 'a@b.com', roles: ['admin'], officeIds: ['o1'] },
};

const ROLES = ['admin'];

const fakeRow = {
  id: 'lib1',
  name: 'Doc',
  description: null,
  type: 'document',
  fileName: 'doc.pdf',
  fileSize: 1000,
  fileMime: 'application/pdf',
  fileKey: 'library/document/lib1/uuid-doc.pdf',
  url: null,
  embedCode: null,
  updatedBy: null,
  categoryCt: null,
  tags: [],
  quickLink: null,
  status: 'published',
  sortOrder: 0,
  viewCount: 0,
  downloadCount: 0,
  officeId: null,
  createdAt: new Date(),
  updatedAt: 0,
  expiresAt: null,
  scanStatus: 'CLEAN',
  createdBy: 'u1',
} as unknown as repo.LibraryFullRow;

beforeEach(() => {
  vi.mocked(acl.enforce).mockReset();
  for (const fn of Object.values(repo)) {
    if (typeof fn === 'function') vi.mocked(fn as ReturnType<typeof vi.fn>).mockReset();
  }
  vi.mocked(repo.addFavorite).mockResolvedValue(undefined);
  vi.mocked(repo.removeFavorite).mockResolvedValue(undefined);
});

describe('library.service — toggleFavorite', () => {
  it('throws ForbiddenError when read denied', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(false);
    await expect(toggleFavorite(ctx, ROLES, 'lib1', true)).rejects.toBeInstanceOf(ForbiddenError);
  });

  it('throws NotFoundError when item missing', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(repo.findItemById).mockResolvedValue(null);
    await expect(toggleFavorite(ctx, ROLES, 'missing', true)).rejects.toBeInstanceOf(NotFoundError);
  });

  it('calls addFavorite and reports favorited:true when turning on', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(repo.findItemById).mockResolvedValue(fakeRow);
    const result = await toggleFavorite(ctx, ROLES, 'lib1', true);
    expect(result).toEqual({ favorited: true });
    expect(repo.addFavorite).toHaveBeenCalledWith(ctx.prisma, 'u1', 'lib1');
    expect(repo.removeFavorite).not.toHaveBeenCalled();
  });

  it('calls removeFavorite and reports favorited:false when turning off', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(repo.findItemById).mockResolvedValue(fakeRow);
    const result = await toggleFavorite(ctx, ROLES, 'lib1', false);
    expect(result).toEqual({ favorited: false });
    expect(repo.removeFavorite).toHaveBeenCalledWith(ctx.prisma, 'u1', 'lib1');
    expect(repo.addFavorite).not.toHaveBeenCalled();
  });
});

describe('library.service — getStats', () => {
  it('throws ForbiddenError when read denied', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(false);
    await expect(getStats(ctx, ROLES, 'lib1')).rejects.toBeInstanceOf(ForbiddenError);
  });

  it('throws NotFoundError when item missing', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(repo.findItemById).mockResolvedValue(null);
    await expect(getStats(ctx, ROLES, 'missing')).rejects.toBeInstanceOf(NotFoundError);
  });

  it('shapes {views,downloads,popularity,daily} from the item + log counts', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(repo.findItemById).mockResolvedValue({
      ...fakeRow,
      viewCount: 120,
      downloadCount: 30,
    } as repo.LibraryFullRow);
    vi.mocked(repo.dailyAccessCounts).mockResolvedValue([]);

    const stats = await getStats(ctx, ROLES, 'lib1');
    expect(stats.views).toBe(120);
    expect(stats.downloads).toBe(30);
    expect(typeof stats.popularity).toBe('number');
    expect(stats.popularity).toBeGreaterThanOrEqual(0);
    expect(stats.popularity).toBeLessThanOrEqual(100);
    expect(Array.isArray(stats.daily)).toBe(true);
  });

  it('pads the daily series to a continuous 30-day window (zero-filled)', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(repo.findItemById).mockResolvedValue(fakeRow);
    vi.mocked(repo.dailyAccessCounts).mockResolvedValue([]);

    const stats = await getStats(ctx, ROLES, 'lib1');
    expect(stats.daily).toHaveLength(30);
    // Ascending by date, every bucket zero-filled when there's no activity.
    for (const d of stats.daily) {
      expect(d).toEqual({ date: d.date, views: 0, downloads: 0 });
      expect(d.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    }
    const dates = stats.daily.map((d) => d.date);
    expect([...dates].sort()).toEqual(dates);
    // Last bucket is today (UTC).
    expect(dates[dates.length - 1]).toBe(new Date().toISOString().slice(0, 10));
  });

  it('honours a custom day window and merges sparse activity into the right bucket', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(repo.findItemById).mockResolvedValue(fakeRow);
    const today = new Date().toISOString().slice(0, 10);
    const sparse: DailyAccessCount[] = [{ date: today, views: 5, downloads: 2 }];
    vi.mocked(repo.dailyAccessCounts).mockResolvedValue(sparse);

    const stats = await getStats(ctx, ROLES, 'lib1', 7);
    expect(stats.daily).toHaveLength(7);
    const last = stats.daily[stats.daily.length - 1];
    expect(last).toEqual({ date: today, views: 5, downloads: 2 });
    // dailyAccessCounts was asked for the same window.
    expect(repo.dailyAccessCounts).toHaveBeenCalledWith(ctx.prisma, 'lib1', 7);
  });
});
