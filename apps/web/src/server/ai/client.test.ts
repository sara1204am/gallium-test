// Unit tests for the provider-agnostic LLM client. The `openai` SDK and the
// `aiEnv` config are mocked at the boundary (mirrors providers/policy.test.ts):
// a hoisted `openaiCreate` stub lets us assert request shaping (messages,
// tools, json mode, token caps) and drive the response mapping (text/usage/
// stopReason/tool-call argument parsing).

import { beforeEach, describe, expect, it, vi } from 'vitest';

const { env, openaiCreate } = vi.hoisted(() => ({
  env: {
    AI_KEY: 'sk-test',
    AI_MODEL: 'gpt-4o-mini',
    AI_BASE_URL: '',
    AI_TIMEOUT_MS: 1000,
    AI_MAX_OUTPUT_TOKENS: 2000,
  } as Record<string, unknown>,
  openaiCreate: vi.fn(),
}));

vi.mock('./env', () => ({ aiEnv: env }));
vi.mock('openai', () => ({
  default: class {
    chat = { completions: { create: openaiCreate } };
  },
}));

import {
  llm,
  agentLlm,
  hasProviderKey,
  createProviderClient,
  type LlmAgentRequest,
} from './client';

beforeEach(() => {
  openaiCreate.mockReset();
  env.AI_KEY = 'sk-test';
  env.AI_MODEL = 'gpt-4o-mini';
  env.AI_BASE_URL = '';
});

const completion = (over: Record<string, unknown> = {}) => ({
  choices: [{ message: { content: 'hello' }, finish_reason: 'stop' }],
  model: 'gpt-4o-mini',
  usage: { prompt_tokens: 5, completion_tokens: 7 },
  ...over,
});

describe('hasProviderKey', () => {
  it('is true when AI_KEY is set', () => {
    expect(hasProviderKey()).toBe(true);
  });
  it('is false when AI_KEY is empty', () => {
    env.AI_KEY = '';
    expect(hasProviderKey()).toBe(false);
  });
});

describe('createProviderClient / requireKey', () => {
  it('throws when no AI key is configured', () => {
    env.AI_KEY = '';
    expect(() => createProviderClient()).toThrow(/AI key not configured/);
  });
  it('builds a client when a key is present', () => {
    expect(createProviderClient('openai', 'custom-model')).toBeDefined();
  });
});

describe('complete', () => {
  it('sends system+user messages and returns text/model/usage', async () => {
    openaiCreate.mockResolvedValue(completion());
    const res = await createProviderClient().complete({ system: 'sys', user: 'usr' });
    expect(res).toEqual({
      text: 'hello',
      model: 'gpt-4o-mini',
      usage: { inputTokens: 5, outputTokens: 7 },
    });
    const arg = openaiCreate.mock.calls[0]![0];
    expect(arg.messages).toEqual([
      { role: 'system', content: 'sys' },
      { role: 'user', content: 'usr' },
    ]);
    expect(arg.max_completion_tokens).toBe(2000);
    expect(arg.response_format).toBeUndefined();
  });

  it('adds json response_format when json:true and respects maxTokens override', async () => {
    openaiCreate.mockResolvedValue(completion());
    await createProviderClient().complete({ system: 's', user: 'u', json: true, maxTokens: 42 });
    const arg = openaiCreate.mock.calls[0]![0];
    expect(arg.response_format).toEqual({ type: 'json_object' });
    expect(arg.max_completion_tokens).toBe(42);
  });

  it('returns empty text and undefined usage when the response is bare', async () => {
    openaiCreate.mockResolvedValue({ choices: [{ message: {} }], model: 'm' });
    const res = await createProviderClient().complete({ system: 's', user: 'u' });
    expect(res.text).toBe('');
    expect(res.usage).toBeUndefined();
  });
});

describe('stream', () => {
  it('yields only non-empty delta content chunks', async () => {
    openaiCreate.mockResolvedValue(
      (async function* () {
        yield { choices: [{ delta: { content: 'a' } }] };
        yield { choices: [{ delta: {} }] }; // no content → skipped
        yield { choices: [{ delta: { content: 'b' } }] };
      })(),
    );
    const out: string[] = [];
    for await (const c of createProviderClient().stream({ system: 's', user: 'u' })) out.push(c);
    expect(out).toEqual(['a', 'b']);
    expect(openaiCreate.mock.calls[0]![0].stream).toBe(true);
  });
});

describe('agentComplete', () => {
  const agentReq: LlmAgentRequest = {
    system: 'sys',
    messages: [
      { role: 'user', content: 'hi' },
      {
        role: 'assistant',
        content: '',
        toolCalls: [{ id: 'tc1', name: 'getX', arguments: { a: 1 } }],
      },
      { role: 'tool', content: '{"r":1}', toolCallId: 'tc1' },
    ],
    tools: [
      {
        name: 'getX',
        description: 'get x',
        parameters: { type: 'object', properties: { a: { type: 'number', description: 'a' } } },
      },
    ],
  };

  it('serializes mixed-role history (tool, assistant-with-tool-calls, user) and tools', async () => {
    openaiCreate.mockResolvedValue(completion({
      choices: [{ message: { content: 'done', tool_calls: [] }, finish_reason: 'stop' }],
    }));
    await agentLlm().agentComplete(agentReq);
    const arg = openaiCreate.mock.calls[0]![0];
    expect(arg.messages[0]).toEqual({ role: 'system', content: 'sys' });
    // assistant message with tool calls: content coerced to null, tool_calls mapped
    expect(arg.messages[2]).toMatchObject({
      role: 'assistant',
      content: null,
      tool_calls: [{ id: 'tc1', type: 'function', function: { name: 'getX', arguments: '{"a":1}' } }],
    });
    // tool message carries the tool_call_id
    expect(arg.messages[3]).toEqual({ role: 'tool', content: '{"r":1}', tool_call_id: 'tc1' });
    expect(arg.tools[0]).toMatchObject({ type: 'function', function: { name: 'getX' } });
    expect(arg.tool_choice).toBe('auto');
  });

  it('maps finish_reason=tool_calls → stopReason tool_use and parses tool arguments', async () => {
    openaiCreate.mockResolvedValue({
      choices: [{
        message: {
          content: null,
          tool_calls: [{ id: 'c1', function: { name: 'doIt', arguments: '{"k":"v"}' } }],
        },
        finish_reason: 'tool_calls',
      }],
      model: 'gpt-4o-mini',
      usage: { prompt_tokens: 1, completion_tokens: 2 },
    });
    const res = await agentLlm().agentComplete(agentReq);
    expect(res.stopReason).toBe('tool_use');
    expect(res.toolCalls).toEqual([{ id: 'c1', name: 'doIt', arguments: { k: 'v' } }]);
    expect(res.usage).toEqual({ inputTokens: 1, outputTokens: 2 });
  });

  it('defaults to {} arguments when tool-call JSON is malformed', async () => {
    openaiCreate.mockResolvedValue({
      choices: [{
        message: { content: null, tool_calls: [{ id: 'c1', function: { name: 'x', arguments: 'not json' } }] },
        finish_reason: 'tool_calls',
      }],
      model: 'm',
    });
    const res = await agentLlm().agentComplete(agentReq);
    expect(res.toolCalls[0]!.arguments).toEqual({});
  });

  it('maps finish_reason=length → max_tokens, and other → end_turn', async () => {
    openaiCreate.mockResolvedValue({
      choices: [{ message: { content: 'cut' }, finish_reason: 'length' }],
      model: 'm',
    });
    expect((await agentLlm().agentComplete(agentReq)).stopReason).toBe('max_tokens');

    openaiCreate.mockResolvedValue({
      choices: [{ message: { content: 'fin' }, finish_reason: 'stop' }],
      model: 'm',
    });
    expect((await agentLlm().agentComplete(agentReq)).stopReason).toBe('end_turn');
  });
});

describe('singleton caching', () => {
  it('llm() and agentLlm() each return a stable cached instance', () => {
    expect(llm()).toBe(llm());
    expect(agentLlm()).toBe(agentLlm());
  });
});
