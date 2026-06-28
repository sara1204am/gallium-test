// Tests for the bug-report-digest scheduled function (runBugReportDigest).
// This module exports a plain async function (not a Worker); it enqueues an
// `email` job per recipient through a BullMQ Queue, which we mock.
import { describe, expect, it, vi, beforeEach } from 'vitest';

vi.mock('../redis', () => ({ redis: {} }));
vi.mock('../logger', () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));

const findMany = vi.fn();
const count = vi.fn();
const groupBy = vi.fn();
vi.mock('../prisma', () => ({ prisma: { user: { findMany }, bug_report: { count, groupBy } } }));

const queueAdd = vi.fn();
vi.mock('bullmq', () => ({ Queue: vi.fn(() => ({ add: queueAdd })) }));

// env.SMTP_HOST gates the whole run.
const env = { SMTP_HOST: 'smtp.test' };
vi.mock('../env', () => ({ env }));

vi.mock('../templates/bug-report-digest-email', () => ({
  renderBugReportDigest: vi.fn(() => ({ subject: 'S', text: 'T', html: '<p>H</p>' })),
}));

async function getRun() {
  const mod = await import('./bug-report-digest.job');
  return mod.runBugReportDigest;
}

describe('runBugReportDigest', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    env.SMTP_HOST = 'smtp.test';
    delete process.env.BUG_REPORT_DIGEST_EMAILS;
    count.mockResolvedValue(0);
    groupBy.mockResolvedValue([]);
    findMany.mockResolvedValue([]);
  });

  it('skips entirely when SMTP_HOST is unset', async () => {
    env.SMTP_HOST = '';
    const run = await getRun();
    await run();
    expect(queueAdd).not.toHaveBeenCalled();
    expect(findMany).not.toHaveBeenCalled();
  });

  it('skips when there are no recipients', async () => {
    findMany.mockResolvedValue([]); // no admins
    const run = await getRun();
    await run();
    expect(queueAdd).not.toHaveBeenCalled();
  });

  it('enqueues one email per admin recipient', async () => {
    findMany.mockResolvedValue([{ email: 'a@x.io' }, { email: 'b@x.io' }]);
    const run = await getRun();
    await run();
    expect(queueAdd).toHaveBeenCalledTimes(2);
    expect(queueAdd).toHaveBeenCalledWith(
      'email',
      expect.objectContaining({ to: 'a@x.io', subject: 'S', html: '<p>H</p>' }),
    );
  });

  it('prefers the env recipient list over the admin query', async () => {
    process.env.BUG_REPORT_DIGEST_EMAILS = 'ops@x.io, lead@x.io';
    const run = await getRun();
    await run();
    expect(findMany).not.toHaveBeenCalled();
    expect(queueAdd).toHaveBeenCalledTimes(2);
    expect(queueAdd).toHaveBeenCalledWith('email', expect.objectContaining({ to: 'ops@x.io' }));
  });
});
