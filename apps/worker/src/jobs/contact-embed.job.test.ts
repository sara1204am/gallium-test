// Tests for the contact-embed worker (build content + upsert pgvector row).
import { describe, expect, it, vi, beforeEach } from 'vitest';

vi.mock('../redis', () => ({ redis: {} }));
vi.mock('../logger', () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));

const findFirst = vi.fn();
const executeRaw = vi.fn();
vi.mock('../prisma', () => ({ prisma: { address_book: { findFirst }, $executeRaw: executeRaw } }));

// Prisma.sql tag — record the interpolated values so we can assert on them.
vi.mock('@prisma/client', () => ({
  Prisma: { sql: (strings: TemplateStringsArray, ...values: unknown[]) => ({ strings, values }) },
}));

const embed = vi.fn();
const fmtVector = vi.fn((v: number[]) => `[${v.join(',')}]`);
vi.mock('../ai/embedding', () => ({ embed, fmtVector }));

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
  data: { contactId: 'c-1' },
  updateProgress: vi.fn().mockResolvedValue(undefined),
});

async function getHandler(): Promise<WorkerHandler> {
  await import('./contact-embed.job');
  const w = workers.find((x) => x.queueName === 'contact-embed');
  if (!w) throw new Error('contact-embed worker not registered');
  return w.handler;
}

describe('contact-embed worker', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    embed.mockResolvedValue([0.1, 0.2, 0.3]);
  });

  it('skips when the contact is missing', async () => {
    findFirst.mockResolvedValue(null);
    const handler = await getHandler();
    await handler(fakeJob());
    expect(embed).not.toHaveBeenCalled();
    expect(executeRaw).not.toHaveBeenCalled();
  });

  it('skips when the built content is empty', async () => {
    findFirst.mockResolvedValue({ id: 'c-1', firstName: null, lastName: null, tags: null });
    const handler = await getHandler();
    await handler(fakeJob());
    expect(embed).not.toHaveBeenCalled();
    expect(executeRaw).not.toHaveBeenCalled();
  });

  it('embeds the content and upserts into search_index', async () => {
    findFirst.mockResolvedValue({
      id: 'c-1',
      firstName: 'Ada',
      lastName: 'Lovelace',
      email: 'ada@x.io',
      organization: 'Analytical',
      tags: ['math'],
      officeId: 'office-9',
    });
    const handler = await getHandler();
    await handler(fakeJob());

    expect(embed).toHaveBeenCalledWith(expect.stringContaining('First name: Ada'));
    expect(executeRaw).toHaveBeenCalledOnce();
    const sqlArg = executeRaw.mock.calls[0]?.[0] as { values: unknown[] };
    // Interpolated values: contactId, content, vectorStr, officeId, now
    expect(sqlArg.values).toContain('c-1');
    expect(sqlArg.values).toContain('office-9');
    expect(sqlArg.values).toContain('[0.1,0.2,0.3]');
  });

  it('propagates an embed failure so BullMQ retries', async () => {
    findFirst.mockResolvedValue({ id: 'c-1', firstName: 'Ada', tags: null });
    embed.mockRejectedValue(new Error('embed down'));
    const handler = await getHandler();
    await expect(handler(fakeJob())).rejects.toThrow('embed down');
    expect(executeRaw).not.toHaveBeenCalled();
  });
});
