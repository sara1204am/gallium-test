// Tests for the dms-scan worker job (Tier 1 stub scanner).
//
// BullMQ Worker, Redis, Prisma, the WS hub, and the logger are mocked. We
// capture the Worker handler (mocked bullmq) and invoke it directly.
import { describe, expect, it, vi, beforeEach } from 'vitest';

vi.mock('../redis', () => ({ redis: {} }));
vi.mock('../logger', () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));

const hubEmit = vi.fn();
vi.mock('../ws/hub', () => ({ hub: { emit: hubEmit } }));

const dmsUpdate = vi.fn().mockResolvedValue({});
vi.mock('../prisma', () => ({ prisma: { dms: { update: dmsUpdate } } }));

type WorkerHandler = (job: unknown) => Promise<unknown>;
const workers: Array<{ queueName: string; handler: WorkerHandler }> = [];
vi.mock('bullmq', () => ({
  Worker: vi.fn((queueName: string, handler: WorkerHandler) => {
    workers.push({ queueName, handler });
    return { on: vi.fn() };
  }),
}));

const fakeJob = (fileName: string) => ({
  id: 'job-1',
  data: { documentId: 'doc-1', filePath: 'dms/doc-1', fileName, userId: 'user-1' },
  updateProgress: vi.fn().mockResolvedValue(undefined),
});

async function getHandler(): Promise<WorkerHandler> {
  await import('./dms-scan.job');
  const w = workers.find((x) => x.queueName === 'dms-scan');
  if (!w) throw new Error('dms-scan worker not registered');
  return w.handler;
}

describe('dms-scan worker', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    dmsUpdate.mockResolvedValue({});
  });

  it('marks a clean file CLEAN and emits a success notification', async () => {
    const handler = await getHandler();
    await handler(fakeJob('report.pdf'));

    expect(dmsUpdate).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 'doc-1' }, data: expect.objectContaining({ scanStatus: 'CLEAN' }) }),
    );
    expect(hubEmit).toHaveBeenCalledWith(
      'user:user-1',
      'notification:new',
      expect.objectContaining({ level: 'success' }),
    );
  });

  it('marks an eicar file INFECTED and emits an error notification', async () => {
    const handler = await getHandler();
    await handler(fakeJob('eicar-test.txt'));

    expect(dmsUpdate).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ scanStatus: 'INFECTED' }) }),
    );
    expect(hubEmit).toHaveBeenCalledWith(
      'user:user-1',
      'notification:new',
      expect.objectContaining({ level: 'error' }),
    );
  });
});
