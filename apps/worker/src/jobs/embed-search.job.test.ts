// Tests for the generic embed-search worker job.
//
// BullMQ Worker, Redis, Prisma, the logger, and the embedding service are mocked.
// We capture the Worker handler (mocked bullmq) and invoke it directly.
import { describe, expect, it, vi, beforeEach } from 'vitest';

vi.mock('../redis', () => ({ redis: {} }));
vi.mock('../logger', () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));

const embed = vi.fn();
vi.mock('../ai/embedding', () => ({
  embed: (t: string) => embed(t),
  fmtVector: (v: number[]) => `[${v.join(',')}]`,
}));

const dmsFindFirst = vi.fn();
const officeFindFirst = vi.fn();
const userFindFirst = vi.fn();
const executeRaw = vi.fn();
vi.mock('../prisma', () => ({
  prisma: {
    dms: { findFirst: dmsFindFirst },
    office: { findFirst: officeFindFirst },
    user: { findFirst: userFindFirst },
    $executeRaw: (...a: unknown[]) => executeRaw(...a),
  },
}));

type WorkerHandler = (job: unknown) => Promise<unknown>;
const workers: Array<{ queueName: string; handler: WorkerHandler }> = [];
vi.mock('bullmq', () => ({
  Worker: vi.fn((queueName: string, handler: WorkerHandler) => {
    workers.push({ queueName, handler });
    return { on: vi.fn() };
  }),
}));

const fakeJob = (data: Record<string, unknown>) => ({
  id: 'job-1',
  data,
  updateProgress: vi.fn().mockResolvedValue(undefined),
});

async function getHandler(): Promise<WorkerHandler> {
  await import('./embed-search.job');
  const w = workers.find((x) => x.queueName === 'embed-search');
  if (!w) throw new Error('embed-search worker not registered');
  return w.handler;
}

describe('embed-search worker', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    embed.mockResolvedValue([0.1, 0.2]);
    executeRaw.mockResolvedValue(1);
  });

  it('deletes from the index on a delete op without loading or embedding', async () => {
    const handler = await getHandler();
    await handler(fakeJob({ entityType: 'dms', entityId: 'd-1', op: 'delete' }));

    expect(dmsFindFirst).not.toHaveBeenCalled();
    expect(embed).not.toHaveBeenCalled();
    expect(executeRaw).toHaveBeenCalledOnce(); // the DELETE
  });

  it('embeds + upserts a live dms entity on upsert', async () => {
    dmsFindFirst.mockResolvedValue({ name: 'Doc', description: 'desc', fileName: 'a.pdf', officeId: 'off-1' });
    const handler = await getHandler();
    await handler(fakeJob({ entityType: 'dms', entityId: 'd-1', op: 'upsert' }));

    expect(embed).toHaveBeenCalledOnce();
    expect(embed.mock.calls[0]![0]).toContain('Doc');
    expect(executeRaw).toHaveBeenCalledOnce(); // the INSERT ... ON CONFLICT
  });

  it('removes from index when the upsert target is gone or empty', async () => {
    dmsFindFirst.mockResolvedValue(null);
    const handler = await getHandler();
    await handler(fakeJob({ entityType: 'dms', entityId: 'd-1', op: 'upsert' }));

    expect(embed).not.toHaveBeenCalled();
    expect(executeRaw).toHaveBeenCalledOnce(); // the cleanup DELETE
  });

  it('handles the user branch (officeId null)', async () => {
    userFindFirst.mockResolvedValue({ firstName: 'A', lastName: 'B', email: 'a@b.c', username: 'ab' });
    const handler = await getHandler();
    await handler(fakeJob({ entityType: 'user', entityId: 'u-1', op: 'upsert' }));

    expect(userFindFirst).toHaveBeenCalledOnce();
    expect(embed).toHaveBeenCalledOnce();
    expect(executeRaw).toHaveBeenCalledOnce();
  });
});
