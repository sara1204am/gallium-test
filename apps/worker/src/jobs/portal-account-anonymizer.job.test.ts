// Tests for the portal-account-anonymizer worker job.
//
// BullMQ Worker, Redis, Prisma, and the logger are mocked. The Prisma
// $transaction is mocked to invoke its callback with a tx stub. We capture the
// Worker handler (mocked bullmq) and invoke it directly.
import { describe, expect, it, vi, beforeEach } from 'vitest';

vi.mock('../redis', () => ({ redis: {} }));
vi.mock('../logger', () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));

const findUnique = vi.fn();
const findMany = vi.fn();
const benUpdate = vi.fn();
const contactDeleteMany = vi.fn();
const transaction = vi.fn();
vi.mock('../prisma', () => ({
  prisma: {
    beneficiary: { findUnique: (...a: unknown[]) => findUnique(...a), findMany: (...a: unknown[]) => findMany(...a) },
    $transaction: (cb: (tx: unknown) => Promise<unknown>) => transaction(cb),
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

const tx = {
  portal_emergency_contact: { deleteMany: (...a: unknown[]) => contactDeleteMany(...a) },
  beneficiary: { update: (...a: unknown[]) => benUpdate(...a) },
};

const fakeJob = (data: Record<string, unknown> = {}) => ({ id: 'job-1', data });

async function getHandler(): Promise<WorkerHandler> {
  await import('./portal-account-anonymizer.job');
  const w = workers.find((x) => x.queueName === 'portal-anonymizer');
  if (!w) throw new Error('portal-anonymizer worker not registered');
  return w.handler;
}

const OLD = new Date(Date.now() - 40 * 24 * 60 * 60 * 1000); // > 30d grace

describe('portal-account-anonymizer worker', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    contactDeleteMany.mockResolvedValue({});
    benUpdate.mockResolvedValue({});
    // Run the callback against the tx stub by default.
    transaction.mockImplementation((cb: (t: unknown) => Promise<unknown>) => cb(tx));
  });

  it('anonymizes a single eligible beneficiary (manual path)', async () => {
    findUnique.mockResolvedValue({ id: 'ben-1', softDelete: false, deletionRequestedAt: OLD });
    const handler = await getHandler();
    await handler(fakeJob({ beneficiaryId: 'ben-1' }));

    expect(contactDeleteMany).toHaveBeenCalledWith({ where: { beneficiaryId: 'ben-1' } });
    expect(benUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'ben-1' },
        data: expect.objectContaining({ softDelete: true, firstName: 'Deleted', email: null }),
      }),
    );
  });

  it('skips a single beneficiary still inside the grace window', async () => {
    findUnique.mockResolvedValue({ id: 'ben-1', softDelete: false, deletionRequestedAt: new Date() });
    const handler = await getHandler();
    await handler(fakeJob({ beneficiaryId: 'ben-1' }));

    expect(benUpdate).not.toHaveBeenCalled();
  });

  it('sweeps a batch and stops on a short page', async () => {
    findMany.mockResolvedValueOnce([{ id: 'a' }, { id: 'b' }]); // < BATCH_SIZE → single page
    const handler = await getHandler();
    await handler(fakeJob());

    expect(findMany).toHaveBeenCalledOnce();
    expect(benUpdate).toHaveBeenCalledTimes(2);
  });

  it('continues the batch when one row fails to anonymize', async () => {
    findMany.mockResolvedValueOnce([{ id: 'a' }, { id: 'b' }]);
    transaction
      .mockImplementationOnce(() => Promise.reject(new Error('row boom')))
      .mockImplementationOnce((cb: (t: unknown) => Promise<unknown>) => cb(tx));
    const handler = await getHandler();
    await expect(handler(fakeJob())).resolves.toBeUndefined();

    // Second row still processed despite the first throwing.
    expect(benUpdate).toHaveBeenCalledTimes(1);
  });
});
