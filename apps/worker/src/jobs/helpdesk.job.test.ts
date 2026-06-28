// Tests for the helpdesk worker job.
//
// BullMQ Worker, Redis, the WS hub, the logger, env, storage, and the helpdesk
// adapter factory are mocked so the test runs with no external dependencies. We
// capture the Worker handler (mocked bullmq) and invoke it directly with a fake
// `job`.
import { describe, expect, it, vi, beforeEach } from 'vitest';

// ─── Mocks (hoisted) ─────────────────────────────────────────────────────────
vi.mock('../redis', () => ({ redis: {} }));
vi.mock('../logger', () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));
vi.mock('../env', () => ({ env: { HELPDESK_PROVIDER: 'none' } }));

const hubEmit = vi.fn();
vi.mock('../ws/hub', () => ({ hub: { emit: hubEmit } }));

const getFile = vi.fn();
vi.mock('../storage', () => ({ getFile: (k: string) => getFile(k) }));

const submit = vi.fn();
vi.mock('../adapters/helpdesk', () => ({ createHelpdeskAdapter: vi.fn(() => ({ submit })) }));

// Capture the BullMQ Worker handler.
type WorkerHandler = (job: unknown) => Promise<unknown>;
const workers: Array<{ queueName: string; handler: WorkerHandler }> = [];
vi.mock('bullmq', () => ({
  Worker: vi.fn((queueName: string, handler: WorkerHandler) => {
    workers.push({ queueName, handler });
    return { on: vi.fn() };
  }),
}));

function fileStream() {
  return {
    // eslint-disable-next-line @typescript-eslint/require-await
    async *[Symbol.asyncIterator]() {
      yield Buffer.from('attachment-bytes');
    },
  };
}

const jobData = {
  userId: 'user-1',
  ticket: {
    subject: 'Broken',
    description: 'It broke',
    severity: 'high' as const,
    pageUrl: '/x',
    userAgent: 'UA',
    qaAnswers: [],
  },
};
const fakeJob = (overrides: Record<string, unknown> = {}) => ({
  id: 'job-1',
  data: { ...jobData, ...overrides },
  updateProgress: vi.fn().mockResolvedValue(undefined),
});

async function getHandler(): Promise<WorkerHandler> {
  await import('./helpdesk.job');
  const w = workers.find((x) => x.queueName === 'helpdesk');
  if (!w) throw new Error('helpdesk worker not registered');
  return w.handler;
}

describe('helpdesk worker', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getFile.mockResolvedValue(fileStream());
    submit.mockResolvedValue({ externalId: 'EXT-1', url: 'https://hd/EXT-1' });
  });

  it('submits the ticket with fetched attachments and emits job:done', async () => {
    const handler = await getHandler();
    const result = await handler(fakeJob({ screenshotKey: 'shots/1.png', videoKey: 'vids/1.webm' }));

    expect(getFile).toHaveBeenCalledTimes(2);
    const submitted = submit.mock.calls[0]![0] as { attachments: Array<{ name: string }> };
    expect(submitted.attachments.map((a) => a.name)).toEqual(['screenshot.png', 'recording.webm']);
    expect(result).toEqual({ externalId: 'EXT-1', url: 'https://hd/EXT-1' });
    expect(hubEmit).toHaveBeenCalledWith(
      'user:user-1',
      'job:done',
      expect.objectContaining({ queue: 'helpdesk', result: expect.objectContaining({ externalId: 'EXT-1' }) }),
    );
  });

  it('skips an attachment that fails to download but still submits', async () => {
    getFile.mockRejectedValueOnce(new Error('minio down'));
    const handler = await getHandler();
    await handler(fakeJob({ screenshotKey: 'shots/1.png' }));

    const submitted = submit.mock.calls[0]![0] as { attachments: unknown[] };
    expect(submitted.attachments).toHaveLength(0);
    expect(hubEmit).toHaveBeenCalledWith('user:user-1', 'job:done', expect.anything());
  });

  it('rethrows when the adapter submit fails (no job:done emitted)', async () => {
    submit.mockRejectedValue(new Error('helpdesk 500'));
    const handler = await getHandler();
    await expect(handler(fakeJob())).rejects.toThrow('helpdesk 500');
    expect(hubEmit).not.toHaveBeenCalledWith('user:user-1', 'job:done', expect.anything());
  });
});
