import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as acl from '../auth/acl';
import * as aiClient from '../ai/client';
import { getLangfuse } from '../ai/langfuse';
import { aiEnv } from '../ai/env';

vi.mock('../auth/acl', () => ({ enforce: vi.fn() }));
vi.mock('../ai/client', () => ({ llm: vi.fn() }));
vi.mock('../ai/langfuse', () => ({ getLangfuse: vi.fn(() => null) }));
// aiEnv is read for AI_KEY / AI_BASE_URL; make it a mutable mock object.
vi.mock('../ai/env', () => ({ aiEnv: { AI_KEY: 'sk-test', AI_BASE_URL: undefined } }));

// Mock the OpenAI SDK — the service does `new OpenAI(...).audio.transcriptions.create`.
const transcribeMock = vi.fn();
vi.mock('openai', () => ({
  default: vi.fn().mockImplementation(() => ({
    audio: { transcriptions: { create: transcribeMock } },
  })),
}));

import { processVoiceFill, type VoiceFillParams } from './ai-voice-fill.service';
import type { RequestContext } from '../http/context';
import { ForbiddenError, BadRequestError } from '../http/errors';

const completeMock = vi.fn();

function makeCtx() {
  return {
    requestId: 'r1',
    prisma: { ai_prompt_log: { create: vi.fn().mockResolvedValue({}) } },
    logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
    user: { id: 'u1', email: 'a@b.com', officeIds: ['o1'] },
  } as unknown as RequestContext;
}

let ctx: RequestContext;

const params = (over: Partial<VoiceFillParams> = {}): VoiceFillParams => ({
  audioBuffer: Buffer.from('fake audio'),
  fileName: 'note.webm',
  fields: [{ key: 'firstName', label: 'First name', type: 'text' }],
  ...over,
});

beforeEach(() => {
  vi.clearAllMocks();
  ctx = makeCtx();
  (aiEnv as { AI_KEY?: string }).AI_KEY = 'sk-test';
  vi.mocked(aiClient.llm).mockReturnValue({ complete: completeMock, stream: vi.fn() } as never);
  vi.mocked(getLangfuse).mockReturnValue(null as never);
  completeMock.mockReset();
  transcribeMock.mockReset();
});

describe('processVoiceFill — authorization & preconditions', () => {
  it('throws ForbiddenError when ai:* read is denied', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(false);
    await expect(processVoiceFill(ctx, ['viewer'], params())).rejects.toMatchObject({
      constructor: ForbiddenError,
      code: 'ai_read_denied',
    });
  });

  it('throws BadRequestError ai_upstream_unavailable when AI_KEY is missing', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    (aiEnv as { AI_KEY?: string }).AI_KEY = '';
    await expect(processVoiceFill(ctx, ['admin'], params())).rejects.toMatchObject({
      constructor: BadRequestError,
      code: 'ai_upstream_unavailable',
    });
  });
});

describe('processVoiceFill — transcription', () => {
  beforeEach(() => vi.mocked(acl.enforce).mockResolvedValue(true));

  it('throws BadRequestError ai_upstream when Whisper fails', async () => {
    transcribeMock.mockRejectedValue(new Error('whisper boom'));
    await expect(processVoiceFill(ctx, ['admin'], params())).rejects.toMatchObject({ code: 'ai_upstream' });
    expect(ctx.logger.error).toHaveBeenCalled();
  });

  it('short-circuits with no extraction when the transcript is blank', async () => {
    transcribeMock.mockResolvedValue({ text: '   ' });
    const res = await processVoiceFill(ctx, ['admin'], params());
    expect(res).toEqual({ transcript: '   ', extracted: [] });
    expect(completeMock).not.toHaveBeenCalled();
  });

  it('passes the language hint to Whisper (defaulting to en)', async () => {
    transcribeMock.mockResolvedValue({ text: '' });
    await processVoiceFill(ctx, ['admin'], params({ language: 'es' }));
    expect(transcribeMock).toHaveBeenCalledWith(expect.objectContaining({ model: 'whisper-1', language: 'es' }));
  });
});

describe('processVoiceFill — extraction', () => {
  beforeEach(() => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    transcribeMock.mockResolvedValue({ text: 'my name is Ana' });
  });

  it('returns extracted fields and logs the prompt on a valid response', async () => {
    completeMock.mockResolvedValue({
      text: '{"extracted":[{"key":"firstName","value":"Ana","confidence":0.9}]}',
      model: 'gpt-x', usage: { inputTokens: 4, outputTokens: 2 },
    });
    const res = await processVoiceFill(ctx, ['admin'], params());
    expect(res.transcript).toBe('my name is Ana');
    expect(res.extracted).toEqual([{ key: 'firstName', value: 'Ana', confidence: 0.9 }]);
    expect(ctx.prisma.ai_prompt_log.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ feature: 'voice-fill', status: 'ok' }) }),
    );
  });

  it('returns empty extraction on a non-JSON LLM response', async () => {
    completeMock.mockResolvedValue({ text: 'no json', model: 'm', usage: undefined });
    const res = await processVoiceFill(ctx, ['admin'], params());
    expect(res.extracted).toEqual([]);
    expect(ctx.logger.warn).toHaveBeenCalled();
  });

  it('returns empty extraction when the JSON fails schema validation', async () => {
    completeMock.mockResolvedValue({
      text: '{"extracted":[{"key":"firstName","value":"Ana","confidence":5}]}',
      model: 'm', usage: undefined,
    });
    const res = await processVoiceFill(ctx, ['admin'], params());
    expect(res.extracted).toEqual([]);
    expect(ctx.logger.warn).toHaveBeenCalled();
  });
});
