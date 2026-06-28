import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as repo from '../repositories/bug-report.repository';

// ─── Module-boundary mocks ────────────────────────────────────────────────────

vi.mock('../repositories/bug-report.repository', () => ({
  createBugReport: vi.fn(),
  findBugReportById: vi.fn(),
  findBugReportWithAssignment: vi.fn(),
  listBugReports: vi.fn(),
  updateBugReportStatus: vi.fn(),
  updateBugReport: vi.fn(),
  markAsDuplicate: vi.fn(),
  countRecentByUserAndPage: vi.fn(),
  findUserBugReports: vi.fn(),
  addBugReportComment: vi.fn(),
  listBugReportComments: vi.fn(),
  upsertAssignment: vi.fn(),
  getAssignment: vi.fn(),
  insertHistory: vi.fn(),
  listHistory: vi.fn(),
}));

vi.mock('../http/rate-limit', () => ({ consumeRateLimit: vi.fn() }));

vi.mock('../storage/storage', () => ({
  storage: { put: vi.fn(), presign: vi.fn() },
}));

vi.mock('../queues/bug-report-ai.queue', () => ({
  bugReportAiQueue: { add: vi.fn() },
}));

vi.mock('./notifications/resolved-bug-notification', () => ({
  notifyBugResolved: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../mailer/templates/bug-assigned', () => ({
  renderBugAssigned: vi.fn(() => ({ subject: 's', text: 't', html: '<p>h</p>' })),
}));

vi.mock('../mailer', () => ({ send: vi.fn().mockResolvedValue(undefined) }));

import {
  submitBugReport,
  updateStatusService,
  markDuplicateService,
  addCommentService,
  listCommentsService,
  assignBugService,
  getAssignmentService,
  listHistoryService,
  getBugReportDetailService,
  listBugReportsService,
  getRecentByUserAndPageService,
  listUserOwnBugReportsService,
  batchUpdateStatusService,
  updateBugReportFieldsService,
} from './bug-report.service';
import { consumeRateLimit } from '../http/rate-limit';
import { storage } from '../storage/storage';
import { bugReportAiQueue } from '../queues/bug-report-ai.queue';
import { notifyBugResolved } from './notifications/resolved-bug-notification';
import { send as sendMail } from '../mailer';
import { TooManyRequestsError, NotFoundError, BadRequestError } from '../http/errors';
import type { RequestContext } from '../http/context';

const ctx = {
  requestId: 'test-req',
  ip: '127.0.0.1',
  prisma: { user: { findUnique: vi.fn() } },
  prismaReplica: null,
  redis: {},
  qc: {},
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
  user: { id: 'u1', email: 'e@e.com', roles: ['admin'], officeIds: ['o1'] },
} as unknown as RequestContext;

function fakeRow(overrides: Record<string, unknown> = {}) {
  return {
    id: 'bug-1',
    userId: 'reporter-1',
    title: 'Title',
    description: 'A long enough description',
    steps: null,
    severity: 'medium',
    pageUrl: '/page',
    userAgent: 'UA',
    status: 'open',
    screenshotKey: null,
    recordingKey: null,
    createdAt: new Date(),
    ...overrides,
  } as never;
}

const meta = {
  title: 'Bug',
  description: 'Something is broken here',
  severity: 'medium' as const,
  pageUrl: '/p',
  userAgent: 'UA',
  recentActions: [],
  consoleErrors: [],
};

beforeEach(() => {
  vi.clearAllMocks();
});

describe('bug-report.service — submitBugReport', () => {
  it('creates report + history + enqueues AI job, returns id/jobId', async () => {
    vi.mocked(consumeRateLimit).mockResolvedValue(undefined);
    vi.mocked(repo.createBugReport).mockResolvedValue(fakeRow());
    vi.mocked(bugReportAiQueue.add).mockResolvedValue({ id: 'job-9' } as never);

    const res = await submitBugReport(ctx, { userId: 'u1', meta });

    expect(res).toEqual({ id: 'bug-1', jobId: 'job-9' });
    expect(repo.insertHistory).toHaveBeenCalledWith(ctx.prisma, 'bug-1', 'u1', '', 'open');
    expect(bugReportAiQueue.add).toHaveBeenCalled();
  });

  it('uploads screenshot + video when provided', async () => {
    vi.mocked(consumeRateLimit).mockResolvedValue(undefined);
    vi.mocked(repo.createBugReport).mockResolvedValue(fakeRow());
    vi.mocked(bugReportAiQueue.add).mockResolvedValue({ id: 'j' } as never);

    await submitBugReport(ctx, {
      userId: 'u1',
      meta,
      screenshot: { buffer: Buffer.from('img'), mime: 'image/png' },
      video: { buffer: Buffer.from('vid'), mime: 'video/webm' },
    });

    expect(storage.put).toHaveBeenCalledTimes(2);
    const created = vi.mocked(repo.createBugReport).mock.calls[0]![1] as unknown as Record<string, unknown>;
    expect(created.screenshotKey).toMatch(/^bug-reports\/.+screenshot/);
    expect(created.recordingKey).toMatch(/^bug-reports\/.+recording/);
  });

  it('propagates TooManyRequestsError from the rate limiter', async () => {
    vi.mocked(consumeRateLimit).mockRejectedValue(new TooManyRequestsError('bug-report-submit'));
    await expect(submitBugReport(ctx, { userId: 'u1', meta })).rejects.toBeInstanceOf(
      TooManyRequestsError,
    );
  });
});

describe('bug-report.service — updateStatusService', () => {
  it('throws NotFoundError when the report does not exist', async () => {
    vi.mocked(repo.findBugReportById).mockResolvedValue(null);
    await expect(
      updateStatusService(ctx, { id: 'x', userId: 'u1', newStatus: 'in_progress' }),
    ).rejects.toBeInstanceOf(NotFoundError);
  });

  it('returns the row unchanged when the status is identical', async () => {
    const row = fakeRow({ status: 'open' });
    vi.mocked(repo.findBugReportById).mockResolvedValue(row);
    const res = await updateStatusService(ctx, { id: 'bug-1', userId: 'u1', newStatus: 'open' });
    expect(res).toBe(row);
    expect(repo.updateBugReportStatus).not.toHaveBeenCalled();
  });

  it('throws BadRequestError on an invalid transition (open → resolved)', async () => {
    vi.mocked(repo.findBugReportById).mockResolvedValue(fakeRow({ status: 'open' }));
    await expect(
      updateStatusService(ctx, { id: 'bug-1', userId: 'u1', newStatus: 'resolved' }),
    ).rejects.toMatchObject({ constructor: BadRequestError, code: 'invalid_status_transition' });
  });

  it('updates + records history on a valid transition', async () => {
    vi.mocked(repo.findBugReportById).mockResolvedValue(fakeRow({ status: 'open' }));
    vi.mocked(repo.updateBugReportStatus).mockResolvedValue(fakeRow({ status: 'in_progress' }));
    await updateStatusService(ctx, { id: 'bug-1', userId: 'u1', newStatus: 'in_progress' });
    expect(repo.updateBugReportStatus).toHaveBeenCalledWith(ctx.prisma, 'bug-1', 'in_progress');
    expect(repo.insertHistory).toHaveBeenCalledWith(ctx.prisma, 'bug-1', 'u1', 'open', 'in_progress');
  });

  it('notifies the reporter when resolved', async () => {
    vi.mocked(repo.findBugReportById).mockResolvedValue(fakeRow({ status: 'in_progress' }));
    vi.mocked(repo.updateBugReportStatus).mockResolvedValue(fakeRow({ status: 'resolved' }));
    await updateStatusService(ctx, { id: 'bug-1', userId: 'u1', newStatus: 'resolved' });
    expect(notifyBugResolved).toHaveBeenCalled();
  });
});

describe('bug-report.service — markDuplicateService', () => {
  it('rejects marking a report as a duplicate of itself', async () => {
    await expect(
      markDuplicateService(ctx, { id: 'a', userId: 'u1', targetId: 'a' }),
    ).rejects.toMatchObject({ constructor: BadRequestError, code: 'cannot_mark_self_as_duplicate' });
  });

  it('throws NotFoundError when the source is missing', async () => {
    vi.mocked(repo.findBugReportById).mockResolvedValueOnce(null).mockResolvedValueOnce(fakeRow());
    await expect(
      markDuplicateService(ctx, { id: 'a', userId: 'u1', targetId: 'b' }),
    ).rejects.toMatchObject({ code: 'bug_report_not_found' });
  });

  it('throws NotFoundError when the target is missing', async () => {
    vi.mocked(repo.findBugReportById).mockResolvedValueOnce(fakeRow()).mockResolvedValueOnce(null);
    await expect(
      markDuplicateService(ctx, { id: 'a', userId: 'u1', targetId: 'b' }),
    ).rejects.toMatchObject({ code: 'target_bug_report_not_found' });
  });

  it('marks duplicate + records history on success', async () => {
    vi.mocked(repo.findBugReportById).mockResolvedValue(fakeRow({ status: 'open' }));
    vi.mocked(repo.markAsDuplicate).mockResolvedValue(fakeRow({ status: 'closed' }));
    await markDuplicateService(ctx, { id: 'a', userId: 'u1', targetId: 'b' });
    expect(repo.markAsDuplicate).toHaveBeenCalledWith(ctx.prisma, 'a', 'b');
    expect(repo.insertHistory).toHaveBeenCalledWith(ctx.prisma, 'a', 'u1', 'open', 'closed');
  });
});

describe('bug-report.service — comments', () => {
  it('addCommentService throws NotFoundError when report missing', async () => {
    vi.mocked(repo.findBugReportById).mockResolvedValue(null);
    await expect(
      addCommentService(ctx, { id: 'x', userId: 'u1', content: 'hi' }),
    ).rejects.toBeInstanceOf(NotFoundError);
  });

  it('addCommentService delegates to the repository on success', async () => {
    vi.mocked(repo.findBugReportById).mockResolvedValue(fakeRow());
    vi.mocked(repo.addBugReportComment).mockResolvedValue({ id: 'c1' } as never);
    await addCommentService(ctx, { id: 'bug-1', userId: 'u1', content: 'hi' });
    expect(repo.addBugReportComment).toHaveBeenCalledWith(ctx.prisma, 'bug-1', 'u1', 'hi');
  });

  it('listCommentsService throws NotFoundError when report missing', async () => {
    vi.mocked(repo.findBugReportById).mockResolvedValue(null);
    await expect(listCommentsService(ctx, 'x')).rejects.toBeInstanceOf(NotFoundError);
  });

  it('listCommentsService returns comments on success', async () => {
    vi.mocked(repo.findBugReportById).mockResolvedValue(fakeRow());
    vi.mocked(repo.listBugReportComments).mockResolvedValue([{ id: 'c1' }] as never);
    await expect(listCommentsService(ctx, 'bug-1')).resolves.toEqual([{ id: 'c1' }]);
  });
});

describe('bug-report.service — assignBugService', () => {
  it('throws NotFoundError when report missing', async () => {
    vi.mocked(repo.findBugReportById).mockResolvedValue(null);
    await expect(
      assignBugService(ctx, { id: 'x', email: 'a@b.com', assignedById: 'u1' }),
    ).rejects.toBeInstanceOf(NotFoundError);
  });

  it('upserts the assignment and sends mail; tolerates presign failure', async () => {
    vi.mocked(repo.findBugReportById).mockResolvedValue(fakeRow({ screenshotKey: 'k.png' }));
    vi.mocked(repo.upsertAssignment).mockResolvedValue({ id: 'as-1' } as never);
    vi.mocked(storage.presign).mockRejectedValue(new Error('presign down'));
    (ctx.prisma as unknown as { user: { findUnique: ReturnType<typeof vi.fn> } }).user.findUnique.mockResolvedValue(
      { firstName: 'A', lastName: 'B' },
    );

    const res = await assignBugService(ctx, { id: 'bug-1', email: 'a@b.com', assignedById: 'u1' });

    expect(res).toEqual({ id: 'as-1' });
    expect(repo.upsertAssignment).toHaveBeenCalledWith(ctx.prisma, 'bug-1', 'a@b.com', undefined, 'u1');
    expect(sendMail).toHaveBeenCalled();
  });
});

describe('bug-report.service — read helpers', () => {
  it('getAssignmentService delegates to the repository', async () => {
    vi.mocked(repo.getAssignment).mockResolvedValue({ id: 'as' } as never);
    await expect(getAssignmentService(ctx, 'bug-1')).resolves.toEqual({ id: 'as' });
  });

  it('listHistoryService throws NotFoundError when report missing', async () => {
    vi.mocked(repo.findBugReportById).mockResolvedValue(null);
    await expect(listHistoryService(ctx, 'x')).rejects.toBeInstanceOf(NotFoundError);
  });

  it('listHistoryService returns history with the supplied limit', async () => {
    vi.mocked(repo.findBugReportById).mockResolvedValue(fakeRow());
    vi.mocked(repo.listHistory).mockResolvedValue([{ id: 'h1' }] as never);
    await listHistoryService(ctx, 'bug-1', 10);
    expect(repo.listHistory).toHaveBeenCalledWith(ctx.prisma, 'bug-1', 10);
  });

  it('getBugReportDetailService throws NotFoundError when report missing', async () => {
    vi.mocked(repo.findBugReportWithAssignment).mockResolvedValue(null);
    await expect(getBugReportDetailService(ctx, 'x')).rejects.toBeInstanceOf(NotFoundError);
  });

  it('getBugReportDetailService presigns media urls (null on failure)', async () => {
    vi.mocked(repo.findBugReportWithAssignment).mockResolvedValue(
      fakeRow({ screenshotKey: 's.png', recordingKey: 'r.webm' }),
    );
    vi.mocked(repo.listHistory).mockResolvedValue([] as never);
    vi.mocked(storage.presign)
      .mockResolvedValueOnce('https://signed/screenshot')
      .mockRejectedValueOnce(new Error('boom'));
    const res = await getBugReportDetailService(ctx, 'bug-1');
    expect(res.screenshotUrl).toBe('https://signed/screenshot');
    expect(res.recordingUrl).toBeNull();
  });

  it('listBugReportsService delegates to the repository', async () => {
    vi.mocked(repo.listBugReports).mockResolvedValue({ rows: [], nextCursor: undefined } as never);
    await listBugReportsService(ctx, { limit: 50 });
    expect(repo.listBugReports).toHaveBeenCalledWith(ctx.prisma, { limit: 50 });
  });

  it('getRecentByUserAndPageService serializes the timestamp', async () => {
    const when = new Date('2026-01-01T00:00:00.000Z');
    vi.mocked(repo.countRecentByUserAndPage).mockResolvedValue({
      count: 2,
      lastReportId: 'bug-1',
      lastReportedAt: when,
    } as never);
    const res = await getRecentByUserAndPageService(ctx, 'u1', '/p', 24);
    expect(res).toEqual({
      count: 2,
      lastReportId: 'bug-1',
      lastReportedAt: '2026-01-01T00:00:00.000Z',
    });
  });

  it('getRecentByUserAndPageService returns null timestamp when none', async () => {
    vi.mocked(repo.countRecentByUserAndPage).mockResolvedValue({
      count: 0,
      lastReportId: null,
      lastReportedAt: null,
    } as never);
    const res = await getRecentByUserAndPageService(ctx, 'u1', '/p', 24);
    expect(res.lastReportedAt).toBeNull();
  });

  it('listUserOwnBugReportsService delegates to the repository', async () => {
    vi.mocked(repo.findUserBugReports).mockResolvedValue([] as never);
    await listUserOwnBugReportsService(ctx, 'u1', 5);
    expect(repo.findUserBugReports).toHaveBeenCalledWith(ctx.prisma, 'u1', 5);
  });
});

describe('bug-report.service — batchUpdateStatusService', () => {
  it('reports per-id outcomes: ok, not_found, invalid_transition, no-op', async () => {
    vi.mocked(repo.findBugReportById).mockImplementation((_p: unknown, id: string) => {
      if (id === 'missing') return Promise.resolve(null);
      if (id === 'already') return Promise.resolve(fakeRow({ status: 'in_progress' }));
      if (id === 'bad') return Promise.resolve(fakeRow({ status: 'open' }));
      return Promise.resolve(fakeRow({ status: 'open' }));
    });
    vi.mocked(repo.updateBugReportStatus).mockResolvedValue(fakeRow());

    const res = await batchUpdateStatusService(ctx, {
      ids: ['ok', 'missing', 'already', 'bad'],
      status: 'in_progress',
      userId: 'u1',
    });

    expect(res.results.ok).toBe('ok');
    expect(res.results.missing).toEqual({ error: 'not_found' });
    expect(res.results.already).toBe('ok'); // from === to, no-op
    expect(res.results.bad).toBe('ok'); // open → in_progress is valid
  });

  it('records error:invalid_transition for a disallowed jump', async () => {
    vi.mocked(repo.findBugReportById).mockResolvedValue(fakeRow({ status: 'open' }));
    const res = await batchUpdateStatusService(ctx, {
      ids: ['x'],
      status: 'resolved', // open → resolved is invalid
      userId: 'u1',
    });
    expect(res.results.x).toEqual({ error: 'invalid_transition' });
  });

  it('records error:internal when the repository throws', async () => {
    vi.mocked(repo.findBugReportById).mockRejectedValue(new Error('db down'));
    const res = await batchUpdateStatusService(ctx, { ids: ['x'], status: 'in_progress', userId: 'u1' });
    expect(res.results.x).toEqual({ error: 'internal' });
  });
});

describe('bug-report.service — updateBugReportFieldsService', () => {
  it('throws NotFoundError when report missing', async () => {
    vi.mocked(repo.findBugReportById).mockResolvedValue(null);
    await expect(
      updateBugReportFieldsService(ctx, { id: 'x', userId: 'u1' }),
    ).rejects.toBeInstanceOf(NotFoundError);
  });

  it('throws BadRequestError on an invalid status transition', async () => {
    vi.mocked(repo.findBugReportById).mockResolvedValue(fakeRow({ status: 'open' }));
    await expect(
      updateBugReportFieldsService(ctx, { id: 'bug-1', userId: 'u1', status: 'resolved' }),
    ).rejects.toMatchObject({ code: 'invalid_status_transition' });
  });

  it('rejects marking self as duplicate', async () => {
    vi.mocked(repo.findBugReportById).mockResolvedValue(fakeRow({ status: 'open' }));
    await expect(
      updateBugReportFieldsService(ctx, { id: 'bug-1', userId: 'u1', duplicateOf: 'bug-1' }),
    ).rejects.toMatchObject({ code: 'cannot_mark_self_as_duplicate' });
  });

  it('updates fields + records history on a valid transition, notifies on resolved', async () => {
    vi.mocked(repo.findBugReportById).mockResolvedValue(fakeRow({ status: 'in_progress' }));
    vi.mocked(repo.updateBugReport).mockResolvedValue(fakeRow({ status: 'resolved' }));
    await updateBugReportFieldsService(ctx, {
      id: 'bug-1',
      userId: 'u1',
      status: 'resolved',
      priority: 'high',
    });
    expect(repo.insertHistory).toHaveBeenCalledWith(ctx.prisma, 'bug-1', 'u1', 'in_progress', 'resolved');
    expect(repo.updateBugReport).toHaveBeenCalled();
    expect(notifyBugResolved).toHaveBeenCalled();
  });
});
