// Tests for the whisper transcription worker job.
//
// BullMQ Worker, Redis, the logger, the WS hub, storage, and the OpenAI client
// are mocked so the test runs with no external dependencies. We capture the
// Worker handler (mocked bullmq) and invoke it directly with a fake `job`.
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
      yield Buffer.from('fake-audio-bytes');
    },
  }),
}));

const transcribe = vi.fn();
const hasAiKey = vi.fn(() => true);
vi.mock('../ai/openai-client', () => ({
  hasAiKey: () => hasAiKey(),
  buildAiClient: vi.fn(() => ({ audio: { transcriptions: { create: transcribe } } })),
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

const jobData = {
  fileKey: 'audio/note.mp3',
  fileName: 'note.mp3',
  userId: 'user-1',
  officeId: 'office-1',
  language: 'en',
};
const fakeJob = () => ({ id: 'job-1', data: jobData, updateProgress: vi.fn().mockResolvedValue(undefined) });

async function getHandler(): Promise<WorkerHandler> {
  await import('./whisper.job');
  const w = workers.find((x) => x.queueName === 'whisper');
  if (!w) throw new Error('whisper worker not registered');
  return w.handler;
}

describe('whisper worker', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    hasAiKey.mockReturnValue(true);
    transcribe.mockResolvedValue({ text: 'hello world' });
  });

  it('transcribes the audio and emits job:complete with the text', async () => {
    const handler = await getHandler();
    await handler(fakeJob());

    expect(transcribe).toHaveBeenCalledWith(
      expect.objectContaining({ model: 'whisper-1', language: 'en' }),
    );
    expect(hubEmit).toHaveBeenCalledWith(
      'user:user-1',
      'job:complete',
      expect.objectContaining({
        type: 'whisper',
        result: expect.objectContaining({ text: 'hello world', fileName: 'note.mp3' }),
      }),
    );
  });

  it('emits job:error and throws when the AI key is missing (no transcription attempted)', async () => {
    hasAiKey.mockReturnValue(false);
    const handler = await getHandler();

    await expect(handler(fakeJob())).rejects.toThrow(/AI_KEY not configured/);
    expect(transcribe).not.toHaveBeenCalled();
    expect(hubEmit).toHaveBeenCalledWith(
      'user:user-1',
      'job:error',
      expect.objectContaining({ type: 'whisper', error: 'AI_KEY not configured' }),
    );
  });

  it('emits job:error and rethrows when transcription fails', async () => {
    transcribe.mockRejectedValue(new Error('whisper boom'));
    const handler = await getHandler();

    await expect(handler(fakeJob())).rejects.toThrow('whisper boom');
    expect(hubEmit).toHaveBeenCalledWith(
      'user:user-1',
      'job:error',
      expect.objectContaining({ type: 'whisper', error: 'whisper boom' }),
    );
  });
});
