// Tests for the contact-followup-score worker (heuristic scoring).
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
  data: { contactId: 'c-1' },
  updateProgress: vi.fn().mockResolvedValue(undefined),
});

async function getHandler(): Promise<WorkerHandler> {
  await import('./contact-followup-score.job');
  const w = workers.find((x) => x.queueName === 'contact-followup-score');
  if (!w) throw new Error('contact-followup-score worker not registered');
  return w.handler;
}

describe('contact-followup-score worker', () => {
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

  it('sums the additive signals (base 50 + consent/email/phone/org)', async () => {
    findFirst.mockResolvedValue({
      consentGiven: true,
      email: 'a@b.c',
      phone: '123',
      organization: 'Acme',
      followUpAt: null,
      lastContactedAt: null,
    });
    const handler = await getHandler();
    await handler(fakeJob());
    // 50 + 20 + 10 + 10 + 10 = 100
    expect(update).toHaveBeenCalledWith({ where: { id: 'c-1' }, data: { aiScore: 100 } });
  });

  it('subtracts up to 30 for overdue follow-up and clamps to 0', async () => {
    const tenDaysAgo = Date.now() - 10 * 86_400_000;
    findFirst.mockResolvedValue({
      consentGiven: false,
      email: null,
      phone: null,
      organization: null,
      followUpAt: new Date(tenDaysAgo), // overdue → −30 (capped)
      lastContactedAt: null,
    });
    const handler = await getHandler();
    await handler(fakeJob());
    // 50 − 30 = 20
    expect(update).toHaveBeenCalledWith({ where: { id: 'c-1' }, data: { aiScore: 20 } });
  });

  it('adds 5 for a recent contact within 30 days', async () => {
    findFirst.mockResolvedValue({
      consentGiven: false,
      email: null,
      phone: null,
      organization: null,
      followUpAt: null,
      lastContactedAt: new Date(Date.now() - 5 * 86_400_000),
    });
    const handler = await getHandler();
    await handler(fakeJob());
    expect(update).toHaveBeenCalledWith({ where: { id: 'c-1' }, data: { aiScore: 55 } });
  });
});
