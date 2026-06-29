// Tests for the portal-form-due-notify scheduler job.
//
// Redis, Prisma, the logger, and the BullMQ email Queue are mocked. This job
// exports a plain async function (no Worker), so we invoke it directly.
import { describe, expect, it, vi, beforeEach } from 'vitest';

vi.mock('../redis', () => ({ redis: {} }));
vi.mock('../logger', () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));

const queueAdd = vi.fn();
vi.mock('bullmq', () => ({
  Queue: vi.fn(() => ({ add: (...a: unknown[]) => queueAdd(...a) })),
}));

const assignmentFindMany = vi.fn();
const notifFindMany = vi.fn();
const notifCreate = vi.fn();
vi.mock('../prisma', () => ({
  prisma: {
    beneficiary_form_assignment: { findMany: (...a: unknown[]) => assignmentFindMany(...a) },
    portal_notification: {
      findMany: (...a: unknown[]) => notifFindMany(...a),
      create: (...a: unknown[]) => notifCreate(...a),
    },
  },
}));

const mkAssignment = (id: string, email: string | null) => ({
  id,
  beneficiaryId: `ben-${id}`,
  dueAt: new Date(Date.now() + 3 * 60 * 60 * 1000),
  beneficiary: { email, firstName: 'Sam', preferredLanguage: 'en' },
  formDefinition: { name: 'Intake' },
});

async function run() {
  const mod = await import('./portal-form-due-notify.job');
  return mod.runPortalFormDueNotify();
}

describe('portal-form-due-notify', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    notifCreate.mockResolvedValue({});
    queueAdd.mockResolvedValue({});
  });

  it('creates a dedup notification and queues an email for each due assignment', async () => {
    assignmentFindMany.mockResolvedValue([mkAssignment('a1', 'a@b.c')]);
    notifFindMany.mockResolvedValue([]); // none already notified
    await run();

    expect(notifCreate).toHaveBeenCalledOnce();
    expect(notifCreate.mock.calls[0]![0].data).toMatchObject({ type: 'form_due', link: 'form_due:a1' });
    expect(queueAdd).toHaveBeenCalledWith('send', expect.objectContaining({ to: 'a@b.c' }));
  });

  it('skips assignments that were already notified', async () => {
    assignmentFindMany.mockResolvedValue([mkAssignment('a1', 'a@b.c')]);
    notifFindMany.mockResolvedValue([{ link: 'form_due:a1' }]);
    await run();

    expect(notifCreate).not.toHaveBeenCalled();
    expect(queueAdd).not.toHaveBeenCalled();
  });

  it('does not queue email when the beneficiary has no email address', async () => {
    assignmentFindMany.mockResolvedValue([mkAssignment('a1', null)]);
    notifFindMany.mockResolvedValue([]);
    await run();

    expect(notifCreate).toHaveBeenCalledOnce();
    expect(queueAdd).not.toHaveBeenCalled();
  });

  it('returns quietly when the assignment query fails', async () => {
    assignmentFindMany.mockRejectedValue(new Error('db down'));
    await expect(run()).resolves.toBeUndefined();
    expect(notifCreate).not.toHaveBeenCalled();
  });

  it('no-ops when there are no due assignments', async () => {
    assignmentFindMany.mockResolvedValue([]);
    await run();
    expect(notifFindMany).not.toHaveBeenCalled();
    expect(notifCreate).not.toHaveBeenCalled();
  });
});
