import { beforeEach, describe, expect, it, vi } from 'vitest';

// Hoisted so the (hoisted) vi.mock factories can reference them. The `env` object
// is mutable and shared with the mocked module, bypassing the real Proxy/cache.
const { env, openaiCreate, anthropicCreate } = vi.hoisted(() => ({
  env: {
    OPENAI_API_KEY: 'sk-openai',
    ANTHROPIC_API_KEY: 'sk-anthropic',
    OPENAI_BASE_URL: '',
    AI_TIMEOUT_MS: 1000,
    AI_VISION_TIMEOUT_MS: 1000,
    AI_MAX_OUTPUT_TOKENS: 2000,
  },
  openaiCreate: vi.fn(),
  anthropicCreate: vi.fn(),
}));
vi.mock('../env', () => ({ aiEnv: env }));
vi.mock('openai', () => ({
  default: class {
    chat = { completions: { create: openaiCreate } };
  },
}));
vi.mock('@anthropic-ai/sdk', () => ({
  default: class {
    messages = { create: anthropicCreate };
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

const anthropicOk = { content: [{ type: 'text', text: '{"ok":true}' }], model: 'claude-sonnet-4-6', usage: { input_tokens: 5, output_tokens: 7 } };
const openaiOk = { choices: [{ message: { content: '{"ok":"openai"}' } }], model: 'gpt-4o', usage: { prompt_tokens: 3, completion_tokens: 9 } };

beforeEach(() => {
  openaiCreate.mockReset();
  anthropicCreate.mockReset();
  env.OPENAI_API_KEY = 'sk-openai';
  env.ANTHROPIC_API_KEY = 'sk-anthropic';
});

describe('runVision provider chain (anthropic primary → openai fallback)', () => {
  it('uses the primary (anthropic) and does not call the fallback on success', async () => {
    anthropicCreate.mockResolvedValue(anthropicOk);
    const res = await runVision(REQ);
    expect(res.text).toBe('{"ok":true}');
    expect(res.model).toBe('claude-sonnet-4-6');
    expect(res.usage).toEqual({ inputTokens: 5, outputTokens: 7 });
    expect(anthropicCreate).toHaveBeenCalledTimes(1);
    expect(openaiCreate).not.toHaveBeenCalled();
  });

  it('falls back to openai when the anthropic call fails', async () => {
    anthropicCreate.mockRejectedValue(new Error('401 invalid'));
    openaiCreate.mockResolvedValue(openaiOk);
    const res = await runVision(REQ);
    expect(res.model).toBe('gpt-4o');
    expect(res.text).toBe('{"ok":"openai"}');
    expect(anthropicCreate).toHaveBeenCalledTimes(1);
    expect(openaiCreate).toHaveBeenCalledTimes(1);
  });

  it('skips a provider with no API key and uses the next one', async () => {
    env.ANTHROPIC_API_KEY = '';
    openaiCreate.mockResolvedValue(openaiOk);
    const res = await runVision(REQ);
    expect(res.model).toBe('gpt-4o');
    expect(anthropicCreate).not.toHaveBeenCalled();
    expect(openaiCreate).toHaveBeenCalledTimes(1);
  });

  it('throws an aggregate error naming every provider when the whole chain fails', async () => {
    anthropicCreate.mockRejectedValue(new Error('claude down'));
    openaiCreate.mockRejectedValue(new Error('401 invalid_api_key'));
    await expect(runVision(REQ)).rejects.toThrow(/anthropic.*claude down.*openai.*401/s);
  });
});
