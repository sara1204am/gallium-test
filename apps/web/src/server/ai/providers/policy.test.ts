import { beforeEach, describe, expect, it, vi } from 'vitest';

// Hoisted so the (hoisted) vi.mock factories can reference them. The `env` object
// is mutable and shared with the mocked module, bypassing the real Proxy/cache.
const { env, openaiCreate } = vi.hoisted(() => ({
  env: {
    AI_KEY: 'sk-test',
    AI_MODEL: 'gpt-4o-mini',
    AI_BASE_URL: '',
    // Vision config (env.ts falls these back to the AI_* values at parse time).
    AI_VISION_KEY: 'sk-test',
    AI_VISION_MODEL: 'gpt-4o-mini',
    AI_VISION_BASE_URL: '',
    AI_TIMEOUT_MS: 1000,
    AI_MAX_OUTPUT_TOKENS: 2000,
  },
  openaiCreate: vi.fn(),
}));
vi.mock('../env', () => ({ aiEnv: env }));
vi.mock('openai', () => ({
  default: class {
    chat = { completions: { create: openaiCreate } };
  },
}));

import { runVision } from './policy';

const REQ = {
  task: 'recognize-template' as const,
  system: 'sys',
  user: 'usr',
  imageBase64: 'AAAA',
  imageMimeType: 'image/png',
  maxTokens: 100,
};

const openaiOk = {
  choices: [{ message: { content: '{"ok":true}' } }],
  model: 'gpt-4o-mini',
  usage: { prompt_tokens: 3, completion_tokens: 9 },
};

beforeEach(() => {
  openaiCreate.mockReset();
  env.AI_KEY = 'sk-test';
  env.AI_MODEL = 'gpt-4o-mini';
  env.AI_VISION_KEY = 'sk-test';
  env.AI_VISION_MODEL = 'gpt-4o-mini';
});

describe('runVision (unified OpenAI-compatible multimodal)', () => {
  it('sends an image_url + text message via AI_MODEL and returns text/model/usage', async () => {
    openaiCreate.mockResolvedValue(openaiOk);
    const res = await runVision(REQ);
    expect(res.text).toBe('{"ok":true}');
    expect(res.model).toBe('gpt-4o-mini');
    expect(res.usage).toEqual({ inputTokens: 3, outputTokens: 9 });
    expect(openaiCreate).toHaveBeenCalledTimes(1);

    const arg = openaiCreate.mock.calls[0]![0] as {
      model: string;
      messages: Array<{ role: string; content: unknown }>;
    };
    expect(arg.model).toBe('gpt-4o-mini');
    const userMsg = arg.messages.find((m) => m.role === 'user')!;
    expect(Array.isArray(userMsg.content)).toBe(true);
    expect((userMsg.content as Array<{ type: string }>).some((p) => p.type === 'image_url')).toBe(true);
  });

  it('throws (and never calls the model) when no AI key is configured', async () => {
    env.AI_VISION_KEY = '';
    await expect(runVision(REQ)).rejects.toThrow(/AI key not configured/);
    expect(openaiCreate).not.toHaveBeenCalled();
  });

  it('propagates the model error', async () => {
    openaiCreate.mockRejectedValue(new Error('401 invalid_api_key'));
    await expect(runVision(REQ)).rejects.toThrow(/401/);
  });
});
