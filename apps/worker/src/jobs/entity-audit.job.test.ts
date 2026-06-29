// Tests for the entity-audit worker job.
import { describe, expect, it, vi, beforeEach } from 'vitest';

vi.mock('../redis', () => ({ redis: {} }));
vi.mock('../logger', () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() } }));

const auditCreate = vi.fn();
vi.mock('../prisma', () => ({ prisma: { entity_audit_log: { create: auditCreate } } }));

// Prisma.JsonNull is referenced by the job for null diffs.
vi.mock('@prisma/client', () => ({ Prisma: { JsonNull: Symbol('JsonNull') } }));

type WorkerHandler = (job: unknown) => Promise<unknown>;
const workers: Array<{ queueName: string; handler: WorkerHandler }> = [];
vi.mock('bullmq', () => ({
  Worker: vi.fn((queueName: string, handler: WorkerHandler) => {
    workers.push({ queueName, handler });
    return { on: vi.fn() };
  }),
}));

const fakeJob = (data: unknown) => ({ id: 'job-1', data });

async function getHandler(): Promise<WorkerHandler> {
  await import('./entity-audit.job');
  const w = workers.find((x) => x.queueName === 'entity-audit');
  if (!w) throw new Error('entity-audit worker not registered');
  return w.handler;
}

describe('entity-audit worker', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    auditCreate.mockResolvedValue({});
  });

  it('writes the audit row with the diff JSON', async () => {
    const handler = await getHandler();
    await handler(
      fakeJob({ model: 'beneficiary', entityId: 'b-1', operation: 'update', userId: 'u-1', diffJson: { a: 1 } }),
    );
    expect(auditCreate).toHaveBeenCalledWith({
      data: { model: 'beneficiary', entityId: 'b-1', operation: 'update', userId: 'u-1', diffJson: { a: 1 } },
    });
  });

  it('uses Prisma.JsonNull when diffJson is null', async () => {
    const { Prisma } = (await import('@prisma/client')) as unknown as { Prisma: { JsonNull: symbol } };
    const handler = await getHandler();
    await handler(
      fakeJob({ model: 'x', entityId: 'e', operation: 'delete', userId: null, diffJson: null }),
    );
    const arg = auditCreate.mock.calls.at(-1)?.[0] as { data: { diffJson: unknown } };
    expect(arg.data.diffJson).toBe(Prisma.JsonNull);
  });

  it('propagates a prisma failure so BullMQ retries', async () => {
    auditCreate.mockRejectedValueOnce(new Error('db down'));
    const handler = await getHandler();
    await expect(
      handler(fakeJob({ model: 'x', entityId: 'e', operation: 'create', userId: 'u', diffJson: {} })),
    ).rejects.toThrow('db down');
  });
});
