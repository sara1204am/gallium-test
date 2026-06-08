import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as repo from '../repositories/alert.repository';

vi.mock('../repositories/alert.repository', () => ({
  listAlerts: vi.fn(),
  findAlertById: vi.fn(),
  createAlert: vi.fn(),
  updateAlert: vi.fn(),
  softDeleteAlert: vi.fn(),
  softDeleteAlerts: vi.fn(),
  tryMarkAlertSent: vi.fn(),
  upsertAlertUser: vi.fn(),
  markAlertRead: vi.fn(),
  markAlertsRead: vi.fn(),
  listAlertTemplates: vi.fn(),
  getAllActiveUserIds: vi.fn(),
  getUserIdsForRoles: vi.fn(),
  getUserIdsForOffices: vi.fn(),
  getActiveUserIds: vi.fn(),
  getUsersByIds: vi.fn(),
}));

const notifyAdd = vi.fn();
const emailAdd = vi.fn();
vi.mock('../queues/notification.queue', () => ({ notificationQueue: { add: (...a: unknown[]) => notifyAdd(...a) } }));
vi.mock('../queues/email.queue', () => ({ emailQueue: { add: (...a: unknown[]) => emailAdd(...a) } }));

import {
  listAlertsService,
  getAlertService,
  createAlertService,
  updateAlertService,
  deleteAlertService,
  deleteAlertsService,
  markReadService,
  sendAlertService,
} from './alert.service';
import { BadRequestError, NotFoundError } from '../http/errors';

const ctx = {
  requestId: 'req',
  ip: '127.0.0.1',
  prisma: {} as never,
  prismaReplica: null,
  redis: {} as never,
  qc: {} as never,
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), child: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() }) } as never,
  user: { id: 'admin', email: 'a@a.com', roles: ['admin'], officeIds: [] },
};

const D = new Date('2026-06-01T10:00:00.000Z');

function detailRow(over: Partial<repo.AlertDetailRow> = {}): repo.AlertDetailRow {
  return {
    id: 'al1', createdAt: D, userId: 'admin', title: 'Hi', content: 'Body\nline2',
    type: 2, priority: 3, scheduledAt: null, sent: false, softDelete: false,
    createdBy: { id: 'admin', firstName: 'Admin', lastName: 'Local', email: 'a@a.com' },
    recipients: [{ recipientType: 'role', recipientId: 'r1' }],
    alertUsers: [{ userId: 'u2', readAt: D, user: { firstName: 'Sof', lastName: 'M', email: 's@s.com' } }],
    ...over,
  } as repo.AlertDetailRow;
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe('listAlertsService', () => {
  it('maps rows to DTOs with ISO dates and passes the cursor', async () => {
    vi.mocked(repo.listAlerts).mockResolvedValue({ rows: [detailRow()], nextCursor: 'al1' });
    const out = await listAlertsService(ctx, { limit: 20 } as never);
    expect(out.nextCursor).toBe('al1');
    expect(out.rows[0]!.createdAt).toBe(D.toISOString());
    expect(out.rows[0]!.recipients[0]).toEqual({ recipientType: 'role', recipientId: 'r1' });
  });
});

describe('getAlertService', () => {
  it('throws NotFound when missing', async () => {
    vi.mocked(repo.findAlertById).mockResolvedValue(null);
    await expect(getAlertService(ctx, 'x')).rejects.toBeInstanceOf(NotFoundError);
  });
  it('maps read receipts with names', async () => {
    vi.mocked(repo.findAlertById).mockResolvedValue(detailRow());
    const out = await getAlertService(ctx, 'al1');
    expect(out.alertUsers[0]).toEqual({ userId: 'u2', readAt: D.toISOString(), user: { firstName: 'Sof', lastName: 'M', email: 's@s.com' } });
  });
});

describe('createAlertService', () => {
  it("maps recipients and 'all' exclusivity, defaults scheduledAt null", async () => {
    vi.mocked(repo.createAlert).mockResolvedValue(detailRow());
    await createAlertService(ctx, { title: 'T', content: 'C', type: 1, priority: 1, recipients: [{ type: 'all' }] } as never, 'admin');
    const arg = vi.mocked(repo.createAlert).mock.calls[0]![1];
    expect(arg.userId).toBe('admin');
    expect(arg.scheduledAt).toBeNull();
    expect(arg.recipients).toEqual([{ recipientType: 'all', recipientId: null }]);
  });
});

describe('updateAlertService', () => {
  it('rejects editing a sent alert', async () => {
    vi.mocked(repo.findAlertById).mockResolvedValue(detailRow({ sent: true }));
    await expect(updateAlertService(ctx, 'al1', { title: 'x' } as never)).rejects.toBeInstanceOf(BadRequestError);
  });
  it('updates a draft', async () => {
    vi.mocked(repo.findAlertById).mockResolvedValue(detailRow());
    vi.mocked(repo.updateAlert).mockResolvedValue(detailRow({ title: 'New' }));
    const out = await updateAlertService(ctx, 'al1', { title: 'New' } as never);
    expect(out.title).toBe('New');
  });
});

describe('deleteAlertService', () => {
  it('NotFound when nothing soft-deleted', async () => {
    vi.mocked(repo.softDeleteAlert).mockResolvedValue(0);
    await expect(deleteAlertService(ctx, 'al1')).rejects.toBeInstanceOf(NotFoundError);
  });
  it('ok when deleted', async () => {
    vi.mocked(repo.softDeleteAlert).mockResolvedValue(1);
    expect(await deleteAlertService(ctx, 'al1')).toEqual({ ok: true });
  });
});

describe('deleteAlertsService', () => {
  it('returns the deleted count', async () => {
    vi.mocked(repo.softDeleteAlerts).mockResolvedValue(3);
    expect(await deleteAlertsService(ctx, ['a', 'b', 'c'])).toEqual({ ok: true, deleted: 3 });
  });
});

describe('markReadService', () => {
  it('marks read and returns ok', async () => {
    vi.mocked(repo.markAlertRead).mockResolvedValue(undefined);
    expect(await markReadService(ctx, 'al1', 'u9')).toEqual({ ok: true });
    expect(repo.markAlertRead).toHaveBeenCalledWith(ctx.prisma, 'al1', 'u9');
  });
});

describe('sendAlertService', () => {
  it('NotFound when missing', async () => {
    vi.mocked(repo.findAlertById).mockResolvedValue(null);
    await expect(sendAlertService(ctx, 'al1')).rejects.toBeInstanceOf(NotFoundError);
  });
  it('rejects an already-sent alert', async () => {
    vi.mocked(repo.findAlertById).mockResolvedValue(detailRow({ sent: true }));
    await expect(sendAlertService(ctx, 'al1')).rejects.toBeInstanceOf(BadRequestError);
  });
  it('rejects when the atomic claim is lost (race)', async () => {
    vi.mocked(repo.findAlertById).mockResolvedValue(detailRow());
    vi.mocked(repo.tryMarkAlertSent).mockResolvedValue(0);
    await expect(sendAlertService(ctx, 'al1')).rejects.toBeInstanceOf(BadRequestError);
  });
  it('claims, resolves role recipients, fans out to notification + email queues', async () => {
    vi.mocked(repo.findAlertById)
      .mockResolvedValueOnce(detailRow())                  // pre-claim load
      .mockResolvedValueOnce(detailRow({ sent: true }));   // post-send reload
    vi.mocked(repo.tryMarkAlertSent).mockResolvedValue(1);
    vi.mocked(repo.getUserIdsForRoles).mockResolvedValue(['u2', 'u3']);
    vi.mocked(repo.getUserIdsForOffices).mockResolvedValue([]);
    vi.mocked(repo.getActiveUserIds).mockResolvedValue([]);
    vi.mocked(repo.getUsersByIds).mockResolvedValue([
      { id: 'u2', email: 's@s.com', firstName: 'Sof', lastName: 'M' },
      { id: 'u3', email: null, firstName: 'No', lastName: 'Mail' },
    ]);
    vi.mocked(repo.upsertAlertUser).mockResolvedValue(undefined);

    const out = await sendAlertService(ctx, 'al1');
    expect(out.sent).toBe(true);
    expect(repo.upsertAlertUser).toHaveBeenCalledTimes(2);
    expect(notifyAdd).toHaveBeenCalledTimes(2);   // both users
    expect(emailAdd).toHaveBeenCalledTimes(1);    // only the one with an email
    const emailArg = emailAdd.mock.calls[0]![1];
    expect(emailArg.html).toContain('Body<br>line2'); // newline → <br>
  });
});
