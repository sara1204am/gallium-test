// Tests for the contact-smart-tag worker (LLM tag suggestion + append).
import { describe, expect, it, vi, beforeEach } from 'vitest';

vi.mock('../redis', () => ({ redis: {} }));
vi.mock('../logger', () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));

const findFirst = vi.fn();
const update = vi.fn();
vi.mock('../prisma', () => ({ prisma: { address_book: { findFirst, update } } }));

const complete = vi.fn();
vi.mock('../ai/llm', () => ({ complete }));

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
  await import('./contact-smart-tag.job');
  const w = workers.find((x) => x.queueName === 'contact-smart-tag');
  if (!w) throw new Error('contact-smart-tag worker not registered');
  return w.handler;
}

const richContact = {
  id: 'c-1',
  organization: 'Acme',
  jobCt: 'Engineer',
  notes: 'Met at conference',
  contactTypeCt: 'partner',
  tags: ['existing'],
};

describe('contact-smart-tag worker', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    update.mockResolvedValue({});
  });

  it('skips when the contact is missing', async () => {
    findFirst.mockResolvedValue(null);
    const handler = await getHandler();
    await handler(fakeJob());
    expect(complete).not.toHaveBeenCalled();
    expect(update).not.toHaveBeenCalled();
  });

  it('skips when there is no context to tag', async () => {
    findFirst.mockResolvedValue({ id: 'c-1', organization: null, jobCt: null, notes: null, contactTypeCt: null, tags: [] });
    const handler = await getHandler();
    await handler(fakeJob());
    expect(complete).not.toHaveBeenCalled();
    expect(update).not.toHaveBeenCalled();
  });

  it('appends novel tags parsed from the LLM JSON array', async () => {
    findFirst.mockResolvedValue(richContact);
    complete.mockResolvedValue('Here are tags: ["tech", "existing", "vip"]');
    const handler = await getHandler();
    await handler(fakeJob());

    // 'existing' filtered (dup) → appended to original list.
    expect(update).toHaveBeenCalledWith({
      where: { id: 'c-1' },
      data: { tags: ['existing', 'tech', 'vip'] },
    });
  });

  it('skips the update when the LLM suggests no new tags', async () => {
    findFirst.mockResolvedValue(richContact);
    complete.mockResolvedValue('["existing"]');
    const handler = await getHandler();
    await handler(fakeJob());
    expect(update).not.toHaveBeenCalled();
  });

  it('swallows an LLM/parse error and skips (no throw, no update)', async () => {
    findFirst.mockResolvedValue(richContact);
    complete.mockRejectedValue(new Error('llm down'));
    const handler = await getHandler();
    await expect(handler(fakeJob())).resolves.toBeUndefined();
    expect(update).not.toHaveBeenCalled();
  });
});
