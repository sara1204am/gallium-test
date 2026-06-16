import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as acl from '../auth/acl';
import * as benRepo from '../repositories/beneficiary.repository';
import * as dmsRepo from '../repositories/dms.repository';
import * as libRepo from '../repositories/library.repository';
import * as notifRepo from '../repositories/notification.repository';
import * as logRepo from '../repositories/system-log.repository';

vi.mock('../auth/acl', () => ({ enforce: vi.fn() }));

// office-scope's descendant expansion — passthrough (no descendants in fixtures).
vi.mock('../repositories/office.repository', () => ({
  getOfficeIdsWithDescendants: vi.fn((_p: unknown, ids: string[]) => Promise.resolve(ids)),
}));

vi.mock('../repositories/beneficiary.repository', () => ({
  countBeneficiaries: vi.fn(),
  groupByOffice: vi.fn(),
  groupByStatus: vi.fn(),
  trendByDay: vi.fn(),
  formCompletionRate: vi.fn(),
  listAssignments: vi.fn(),
  listBeneficiaries: vi.fn(),
}));
vi.mock('../repositories/dms.repository', () => ({
  countDms: vi.fn(),
  listAll: vi.fn(),
}));
vi.mock('../repositories/library.repository', () => ({
  countLibrary: vi.fn(),
  findTop: vi.fn(),
}));
vi.mock('../repositories/notification.repository', () => ({
  countUnread: vi.fn(),
}));
vi.mock('../repositories/system-log.repository', () => ({
  listAppLogs: vi.fn(),
}));

import { resolveWidgetData } from './widget-data.service';
import { BadRequestError } from '../http/errors';

const loggerMock = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), child: () => ({ info: vi.fn() }) };

// office.findMany used by the by-office chart resolver.
const officeFindMany = vi.fn();

function makeCtx(roles: string[], officeIds: string[]) {
  return {
    requestId: 'r1',
    ip: '127.0.0.1',
    prisma: { office: { findMany: officeFindMany } } as never,
    prismaReplica: null,
    redis: {} as never,
    qc: {} as never,
    logger: loggerMock as never,
    user: { id: 'u1', email: 'a@b.com', roles, officeIds },
  };
}

const adminCtx = makeCtx(['admin'], []);
const scopedCtx = makeCtx(['staff'], ['office-1']);

beforeEach(() => {
  vi.mocked(acl.enforce).mockReset();
  officeFindMany.mockReset().mockResolvedValue([]);
  for (const mod of [benRepo, dmsRepo, libRepo, notifRepo, logRepo]) {
    for (const fn of Object.values(mod)) {
      if (typeof fn === 'function') vi.mocked(fn as ReturnType<typeof vi.fn>).mockReset();
    }
  }
});

describe('resolveWidgetData — dispatch', () => {
  it('rejects an unknown / custom source', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    await expect(resolveWidgetData(adminCtx, 'custom')).rejects.toBeInstanceOf(BadRequestError);
  });
});

describe('kpi.beneficiaries — office scope', () => {
  it('admin (scope undefined) passes no office filter', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true); // admin
    vi.mocked(benRepo.countBeneficiaries).mockResolvedValue(42);
    const data = await resolveWidgetData(adminCtx, 'kpi.beneficiaries');
    expect(data).toMatchObject({ value: 42 });
    // First call is the total count — officeIds must be undefined for admin.
    expect(vi.mocked(benRepo.countBeneficiaries).mock.calls[0]?.[1]).toMatchObject({ officeIds: undefined });
  });

  it('scoped user passes the office allowlist', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(false); // not admin
    vi.mocked(benRepo.countBeneficiaries).mockResolvedValue(7);
    await resolveWidgetData(scopedCtx, 'kpi.beneficiaries');
    expect(vi.mocked(benRepo.countBeneficiaries).mock.calls[0]?.[1]).toMatchObject({ officeIds: ['office-1'] });
  });
});

describe('kpi.documents / kpi.library', () => {
  it('documents: scoped user filters by office', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(false);
    vi.mocked(dmsRepo.countDms).mockResolvedValue(3);
    const data = await resolveWidgetData(scopedCtx, 'kpi.documents');
    expect(data).toMatchObject({ value: 3 });
    expect(vi.mocked(dmsRepo.countDms).mock.calls[0]?.[1]).toMatchObject({ officeIds: ['office-1'] });
  });

  it('library: admin passes no office filter', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(libRepo.countLibrary).mockResolvedValue(9);
    await resolveWidgetData(adminCtx, 'kpi.library');
    expect(vi.mocked(libRepo.countLibrary).mock.calls[0]?.[1]).toMatchObject({ officeIds: undefined });
  });
});

describe('kpi.notifications — user scoped (not office)', () => {
  it('counts the calling user\'s unread', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(notifRepo.countUnread).mockResolvedValue(5);
    const data = await resolveWidgetData(scopedCtx, 'kpi.notifications');
    expect(data).toMatchObject({ value: 5 });
    expect(vi.mocked(notifRepo.countUnread)).toHaveBeenCalledWith(expect.anything(), 'u1');
  });
});

describe('kpi.formCompletion', () => {
  it('formats a percentage from completed/total', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(benRepo.formCompletionRate).mockResolvedValue({ completed: 3, total: 4 });
    const data = await resolveWidgetData(adminCtx, 'kpi.formCompletion');
    expect(data).toMatchObject({ value: '75%' });
  });

  it('handles zero assignments without dividing by zero', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(benRepo.formCompletionRate).mockResolvedValue({ completed: 0, total: 0 });
    const data = await resolveWidgetData(adminCtx, 'kpi.formCompletion');
    expect(data).toMatchObject({ value: '0%' });
  });
});

describe('list resolvers', () => {
  it('list.recentDocuments maps dms rows + scoped office filter', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(false);
    vi.mocked(dmsRepo.listAll).mockResolvedValue({
      rows: [{ name: 'Doc A', categoryCt: 'cat', createdAt: new Date('2026-01-01') }],
      total: 1,
      nextCursor: undefined,
    } as never);
    const data = await resolveWidgetData(scopedCtx, 'list.recentDocuments');
    expect(data).toMatchObject({ rows: [{ title: 'Doc A' }] });
    expect(vi.mocked(dmsRepo.listAll).mock.calls[0]?.[1]?.filters).toMatchObject({ officeIds: ['office-1'] });
  });

  it('list.recentBeneficiaries maps name + injects office allowlist', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(false);
    vi.mocked(benRepo.listBeneficiaries).mockResolvedValue({
      rows: [{ id: 'b1', firstName: 'Ada', lastName: 'Lovelace', username: 'ada', status: 'active', createdAt: new Date(), office: { id: 'office-1', name: 'HQ', code: 'HQ' } }],
      nextCursor: undefined,
      total: 1,
    } as never);
    const data = await resolveWidgetData(scopedCtx, 'list.recentBeneficiaries') as { rows: Array<{ title: string }> };
    expect(data.rows[0]?.title).toBe('Ada Lovelace');
    expect(vi.mocked(benRepo.listBeneficiaries).mock.calls[0]?.[1]?.filters).toMatchObject({ officeIds: ['office-1'] });
  });

  it('list.topViewed orders by viewCount with office scope', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(false);
    vi.mocked(libRepo.findTop).mockResolvedValue([
      { name: 'Vid', type: 'video', viewCount: 12, downloadCount: 1 },
    ] as never);
    await resolveWidgetData(scopedCtx, 'list.topViewed');
    expect(vi.mocked(libRepo.findTop).mock.calls[0]?.[1]).toMatchObject({ orderBy: 'viewCount', officeIds: ['office-1'] });
  });

  it('list.formAssignments flags overdue pending rows', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    const past = new Date(Date.now() - 86_400_000);
    vi.mocked(benRepo.listAssignments).mockResolvedValue([
      { id: 'a1', status: 'pending', dueAt: past, completedAt: null, assignedAt: new Date(), beneficiary: { firstName: 'B', lastName: 'C' }, formDefinition: { name: 'Intake' } },
    ] as never);
    const data = await resolveWidgetData(adminCtx, 'list.formAssignments') as { rows: Array<{ pill: string }> };
    expect(data.rows[0]?.pill).toBe('overdue');
  });
});

describe('chart resolvers', () => {
  it('chart.beneficiariesByOffice resolves office names', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(benRepo.groupByOffice).mockResolvedValue([
      { officeId: 'office-1', count: 5 },
      { officeId: 'office-2', count: 2 },
    ]);
    officeFindMany.mockResolvedValue([
      { id: 'office-1', name: 'HQ' },
      { id: 'office-2', name: 'Branch' },
    ]);
    const data = await resolveWidgetData(adminCtx, 'chart.beneficiariesByOffice') as { labels: string[]; values: number[]; chartType: string };
    expect(data.chartType).toBe('bar');
    expect(data.labels).toEqual(['HQ', 'Branch']);
    expect(data.values).toEqual([5, 2]);
  });

  it('chart.beneficiariesByStatus returns a pie', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(false);
    vi.mocked(benRepo.groupByStatus).mockResolvedValue([{ status: 'active', count: 4 }]);
    const data = await resolveWidgetData(scopedCtx, 'chart.beneficiariesByStatus') as { chartType: string };
    expect(data.chartType).toBe('pie');
    expect(vi.mocked(benRepo.groupByStatus).mock.calls[0]?.[1]).toMatchObject({ officeIds: ['office-1'] });
  });

  it('chart.beneficiaryTrend zero-fills the daily series for the period', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    const today = new Date().toISOString().slice(0, 10);
    vi.mocked(benRepo.trendByDay).mockResolvedValue([{ date: today, count: 3 }]);
    const data = await resolveWidgetData(adminCtx, 'chart.beneficiaryTrend', { period: 7 }) as { labels: string[]; values: number[]; chartType: string };
    expect(data.chartType).toBe('line');
    expect(data.labels).toHaveLength(7);
    expect(data.values).toHaveLength(7);
    expect(data.values[6]).toBe(3); // last day filled with the row's count
    expect(vi.mocked(benRepo.trendByDay).mock.calls[0]?.[1]).toMatchObject({ days: 7 });
  });
});

describe('feed.activity — admin vs scoped userId filtering', () => {
  it('admin (scope undefined) gets the global feed (no userId filter)', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true); // admin
    vi.mocked(logRepo.listAppLogs).mockResolvedValue({
      rows: [{ module: 'beneficiary', userId: 'someone', actionType: 'create', metadata: { target: 'B' }, createdAt: new Date() }],
      nextCursor: null,
    } as never);
    const data = await resolveWidgetData(adminCtx, 'feed.activity') as { rows: Array<{ module: string }> };
    expect(data.rows[0]?.module).toBe('beneficiary');
    expect(vi.mocked(logRepo.listAppLogs).mock.calls[0]?.[1]).not.toHaveProperty('userId');
  });

  it('scoped user (scope defined) is filtered to their own userId', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(false); // not admin
    vi.mocked(logRepo.listAppLogs).mockResolvedValue({ rows: [], nextCursor: null } as never);
    await resolveWidgetData(scopedCtx, 'feed.activity');
    expect(vi.mocked(logRepo.listAppLogs).mock.calls[0]?.[1]).toMatchObject({ userId: 'u1' });
  });
});
