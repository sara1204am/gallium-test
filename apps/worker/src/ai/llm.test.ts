// llm.complete wraps a chat.completions call. We mock the client builder and env
// and assert the request shape + content extraction.
import { describe, it, expect, vi, beforeEach } from 'vitest';

const { create, buildAiClient } = vi.hoisted(() => {
  const create = vi.fn();
  return { create, buildAiClient: vi.fn(() => ({ chat: { completions: { create } } })) };
});
vi.mock('./openai-client', () => ({ buildAiClient }));
vi.mock('../env', () => ({ env: { AI_MODEL: 'gpt-test' } }));

import { complete } from './llm';

beforeEach(() => {
  create.mockReset();
  buildAiClient.mockClear();
});

describe('complete', () => {
  it('sends system+user messages with the env model and returns the content', async () => {
    create.mockResolvedValue({ choices: [{ message: { content: 'hello' } }] });
    const out = await complete({ system: 'S', user: 'U' });
    expect(out).toBe('hello');
    expect(create).toHaveBeenCalledWith({
      model: 'gpt-test',
      messages: [
        { role: 'system', content: 'S' },
        { role: 'user', content: 'U' },
      ],
      max_completion_tokens: 512,
    });
  });

  it('honors maxTokens and requests JSON response_format when json:true', async () => {
    create.mockResolvedValue({ choices: [{ message: { content: '{}' } }] });
    await complete({ system: 'S', user: 'U', json: true, maxTokens: 99 });
    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({
        max_completion_tokens: 99,
        response_format: { type: 'json_object' },
      }),
    );
  });

  it('returns an empty string when the model returns no content', async () => {
    create.mockResolvedValue({ choices: [] });
    expect(await complete({ system: 'S', user: 'U' })).toBe('');
  });

  it('builds the client lazily and reuses the singleton across calls', async () => {
    // Fresh module registry so the cached client starts null for this assertion.
    vi.resetModules();
    buildAiClient.mockClear();
    const fresh = await import('./llm');
    create.mockResolvedValue({ choices: [{ message: { content: 'x' } }] });
    await fresh.complete({ system: 'S', user: 'U' });
    await fresh.complete({ system: 'S', user: 'U' });
    expect(buildAiClient).toHaveBeenCalledOnce();
  });
});
