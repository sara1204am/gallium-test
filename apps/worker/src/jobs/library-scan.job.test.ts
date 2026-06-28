// Tests for the library-scan worker job.
//
// BullMQ Worker, Redis, Prisma, the WS hub, the logger, storage, and the
// scanner are mocked so the test runs with no external dependencies. We capture
// the Worker handler (mocked bullmq) and invoke it directly with a fake `job`.
import { describe, expect, it, vi, beforeEach } from 'vitest';

// ─── Mocks (hoisted) ─────────────────────────────────────────────────────────
vi.mock('../redis', () => ({ redis: {} }));
vi.mock('../logger', () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));

const hubEmit = vi.fn();
vi.mock('../ws/hub', () => ({ hub: { emit: hubEmit } }));

vi.mock('../storage', () => ({
  getFile: vi.fn().mockResolvedValue({
    // eslint-disable-next-line @typescript-eslint/require-await
    async *[Symbol.asyncIterator]() {
      yield Buffer.from('file-bytes');
    },
  }),
}));

const scanStream = vi.fn();
vi.mock('../scan', () => ({ scanner: { scanStream: (s: unknown) => scanStream(s) } }));

const libUpdate = vi.fn().mockResolvedValue({});
const libLogCreate = vi.fn().mockResolvedValue({});
const auditCreate = vi.fn().mockResolvedValue({});
vi.mock('../prisma', () => ({
  prisma: {
    library: { update: libUpdate },
    library_log: { create: libLogCreate },
    entity_audit_log: { create: auditCreate },
  },
}));

// Capture the BullMQ Worker handler.
type WorkerHandler = (job: unknown) => Promise<unknown>;
const workers: Array<{ queueName: string; handler: WorkerHandler }> = [];
vi.mock('bullmq', () => ({
  Worker: vi.fn((queueName: string, handler: WorkerHandler) => {
    workers.push({ queueName, handler });
    return { on: vi.fn() };
  }),
}));

const jobData = { libraryId: 'lib-1', fileKey: 'library/lib-1.bin', fileName: 'doc.pdf', userId: 'user-1' };
const fakeJob = () => ({ id: 'job-1', data: jobData, updateProgress: vi.fn().mockResolvedValue(undefined) });

async function getHandler(): Promise<WorkerHandler> {
  await import('./library-scan.job');
  const w = workers.find((x) => x.queueName === 'library-scan');
  if (!w) throw new Error('library-scan worker not registered');
  return w.handler;
}

describe('library-scan worker', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    scanStream.mockResolvedValue({ status: 'CLEAN' });
    libUpdate.mockResolvedValue({});
    libLogCreate.mockResolvedValue({});
    auditCreate.mockResolvedValue({});
  });

  it('writes CLEAN status, dual audit trail, and a success notification', async () => {
    const handler = await getHandler();
    await handler(fakeJob());

    expect(libUpdate).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ scanStatus: 'CLEAN' }) }),
    );
    const log = libLogCreate.mock.calls[0]![0] as { data: { actionType: string; userId: string } };
    expect(log.data.actionType).toBe('scan_clean');
    expect(log.data.userId).toBe('system:library-scan');
    expect(auditCreate).toHaveBeenCalledOnce();
    expect(hubEmit).toHaveBeenCalledWith(
      'user:user-1',
      'notification:new',
      expect.objectContaining({ level: 'success' }),
    );
  });

  it('records scan_infected + an error notification for an INFECTED result', async () => {
    scanStream.mockResolvedValue({ status: 'INFECTED', signature: 'Eicar-Test-Signature' });
    const handler = await getHandler();
    await handler(fakeJob());

    expect(libUpdate).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ scanStatus: 'INFECTED' }) }),
    );
    const log = libLogCreate.mock.calls[0]![0] as { data: { actionType: string; metadata: { signature?: string } } };
    expect(log.data.actionType).toBe('scan_infected');
    expect(log.data.metadata.signature).toBe('Eicar-Test-Signature');
    expect(hubEmit).toHaveBeenCalledWith(
      'user:user-1',
      'notification:new',
      expect.objectContaining({ level: 'error' }),
    );
  });

  it('rethrows when the scanner throws (status not written)', async () => {
    scanStream.mockRejectedValue(new Error('clamd down'));
    const handler = await getHandler();
    await expect(handler(fakeJob())).rejects.toThrow('clamd down');
    expect(libUpdate).not.toHaveBeenCalled();
    expect(libLogCreate).not.toHaveBeenCalled();
  });
});
