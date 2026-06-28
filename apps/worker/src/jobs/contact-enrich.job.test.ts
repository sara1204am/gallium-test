// Tests for the contact-enrich worker (scaffold status-marker stamp).
import { describe, expect, it, vi, beforeEach } from 'vitest';

vi.mock('../redis', () => ({ redis: {} }));
vi.mock('../logger', () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));

const findFirst = vi.fn();
const update = vi.fn();
vi.mock('../prisma', () => ({ prisma: { address_book: { findFirst, update } } }));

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
  data: { contactId: 'c-1', provider: 'hunter' },
  updateProgress: vi.fn().mockResolvedValue(undefined),
});

async function getHandler(): Promise<WorkerHandler> {
  await import('./contact-enrich.job');
  const w = workers.find((x) => x.queueName === 'contact-enrich');
  if (!w) throw new Error('contact-enrich worker not registered');
  return w.handler;
}

describe('contact-enrich worker', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    update.mockResolvedValue({});
  });

  it('skips (no update) when the contact is missing', async () => {
    findFirst.mockResolvedValue(null);
    const handler = await getHandler();
    await handler(fakeJob());
    expect(update).not.toHaveBeenCalled();
  });

  it('stamps a no-provider scaffold status marker into enrichedJson', async () => {
    findFirst.mockResolvedValue({ id: 'c-1' });
    const handler = await getHandler();
    await handler(fakeJob());

    const arg = update.mock.calls.at(-1)?.[0] as {
      where: { id: string };
      data: { enrichedJson: { _scaffold: boolean; provider: string; status: string } };
    };
    expect(arg.where.id).toBe('c-1');
    expect(arg.data.enrichedJson).toMatchObject({
      _scaffold: true,
      provider: 'hunter',
      status: 'no_provider_configured',
    });
  });
});
