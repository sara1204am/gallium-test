// Tests for the embed-beneficiary worker job.
//
// BullMQ Worker, Redis, Prisma, the logger, and the embedding service are mocked
// so the test runs with no external dependencies. We capture the Worker handler
// (mocked bullmq) and invoke it directly with a fake `job`.
import { describe, expect, it, vi, beforeEach } from 'vitest';

vi.mock('../redis', () => ({ redis: {} }));
vi.mock('../logger', () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));

const embed = vi.fn();
vi.mock('../ai/embedding', () => ({
  embed: (t: string) => embed(t),
  fmtVector: (v: number[]) => `[${v.join(',')}]`,
}));

const findFirst = vi.fn();
const executeRaw = vi.fn();
vi.mock('../prisma', () => ({
  prisma: { beneficiary: { findFirst }, $executeRaw: (...a: unknown[]) => executeRaw(...a) },
}));

type WorkerHandler = (job: unknown) => Promise<unknown>;
const workers: Array<{ queueName: string; handler: WorkerHandler }> = [];
vi.mock('bullmq', () => ({
  Worker: vi.fn((queueName: string, handler: WorkerHandler) => {
    workers.push({ queueName, handler });
    return { on: vi.fn() };
  }),
}));

const fakeJob = () => ({
  id: 'job-1',
  data: { beneficiaryId: 'ben-1' },
  updateProgress: vi.fn().mockResolvedValue(undefined),
});

async function getHandler(): Promise<WorkerHandler> {
  await import('./embed-beneficiary.job');
  const w = workers.find((x) => x.queueName === 'embed-beneficiary');
  if (!w) throw new Error('embed-beneficiary worker not registered');
  return w.handler;
}

describe('embed-beneficiary worker', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    embed.mockResolvedValue([0.1, 0.2, 0.3]);
    executeRaw.mockResolvedValue(1);
  });

  it('embeds + upserts a live beneficiary into search_index', async () => {
    findFirst.mockResolvedValue({ id: 'ben-1', firstName: 'Ann', lastName: 'Lee', officeId: 'off-1' });
    const handler = await getHandler();
    await handler(fakeJob());

    expect(embed).toHaveBeenCalledOnce();
    // Embedded content includes the built field text.
    expect(embed.mock.calls[0]![0]).toContain('First name: Ann');
    // Upsert happened (the INSERT ... ON CONFLICT raw query).
    expect(executeRaw).toHaveBeenCalledOnce();
  });

  it('removes a missing/soft-deleted beneficiary from the index without embedding', async () => {
    findFirst.mockResolvedValue(null);
    const handler = await getHandler();
    await handler(fakeJob());

    expect(embed).not.toHaveBeenCalled();
    // The DELETE FROM search_index raw query runs.
    expect(executeRaw).toHaveBeenCalledOnce();
  });

  it('skips embedding when the built content is empty', async () => {
    findFirst.mockResolvedValue({ id: 'ben-1', officeId: null });
    const handler = await getHandler();
    await handler(fakeJob());

    expect(embed).not.toHaveBeenCalled();
    expect(executeRaw).not.toHaveBeenCalled();
  });
});
