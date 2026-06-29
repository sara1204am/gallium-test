// Tests for the OCR worker job.
//
// BullMQ Worker, Redis, the logger, the WS hub, storage, and tesseract.js are
// mocked so the test runs with no external dependencies. We capture the Worker
// handler (mocked bullmq) and invoke it directly with a fake `job`.
import { describe, expect, it, vi, beforeEach } from 'vitest';

vi.mock('../redis', () => ({ redis: {} }));
vi.mock('../logger', () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));

const hubEmit = vi.fn();
vi.mock('../ws/hub', () => ({ hub: { emit: hubEmit } }));

vi.mock('../storage', () => ({
  getFile: vi.fn().mockResolvedValue({
    // eslint-disable-next-line @typescript-eslint/require-await
    async *[Symbol.asyncIterator]() {
      yield Buffer.from('fake-image-bytes');
    },
  }),
}));

const recognize = vi.fn();
vi.mock('tesseract.js', () => ({ default: { recognize: (...a: unknown[]) => recognize(...a) } }));

type WorkerHandler = (job: unknown) => Promise<unknown>;
const workers: Array<{ queueName: string; handler: WorkerHandler }> = [];
vi.mock('bullmq', () => ({
  Worker: vi.fn((queueName: string, handler: WorkerHandler) => {
    workers.push({ queueName, handler });
    return { on: vi.fn() };
  }),
}));

const jobData = { fileKey: 'dms/scan.png', fileName: 'scan.png', userId: 'user-1', officeId: 'off-1' };
const fakeJob = () => ({ id: 'job-1', data: jobData, updateProgress: vi.fn().mockResolvedValue(undefined) });

async function getHandler(): Promise<WorkerHandler> {
  await import('./ocr.job');
  const w = workers.find((x) => x.queueName === 'ocr');
  if (!w) throw new Error('ocr worker not registered');
  return w.handler;
}

describe('ocr worker', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    recognize.mockResolvedValue({ data: { text: 'extracted text', confidence: 92 } });
  });

  it('runs tesseract and emits job:complete with the text + confidence', async () => {
    const handler = await getHandler();
    await handler(fakeJob());

    expect(recognize).toHaveBeenCalledOnce();
    expect(hubEmit).toHaveBeenCalledWith(
      'user:user-1',
      'job:complete',
      expect.objectContaining({
        type: 'ocr',
        result: expect.objectContaining({ text: 'extracted text', confidence: 92, fileName: 'scan.png' }),
      }),
    );
  });

  it('emits job:error and rethrows when tesseract fails', async () => {
    recognize.mockRejectedValue(new Error('ocr boom'));
    const handler = await getHandler();

    await expect(handler(fakeJob())).rejects.toThrow('ocr boom');
    expect(hubEmit).toHaveBeenCalledWith(
      'user:user-1',
      'job:error',
      expect.objectContaining({ type: 'ocr', error: 'ocr boom' }),
    );
  });
});
