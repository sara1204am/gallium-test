import { describe, it, expect, vi, beforeEach } from 'vitest';

// Mock the module boundary: redis, prisma (ai_prompt_log), logger, llm client,
// and the semantic-cache layer. We drive the cache state via `redisState.status`.
const completeMock = vi.hoisted(() => vi.fn());
const createMock = vi.hoisted(() => vi.fn().mockResolvedValue({ id: 'log-1' }));
const redisState = vi.hoisted(() => ({ status: 'end' as string, get: vi.fn(), set: vi.fn() }));

vi.mock('../redis', () => ({ redis: redisState }));
vi.mock('../prisma', () => ({ prisma: { ai_prompt_log: { create: createMock } } }));
vi.mock('../logger', () => ({ logger: { warn: vi.fn() } }));
vi.mock('./client', () => ({ llm: () => ({ complete: completeMock }) }));
vi.mock('./semantic-cache', () => ({
  semanticCacheLookup: vi.fn().mockResolvedValue(null),
  semanticCacheStore: vi.fn().mockResolvedValue(undefined),
}));

import { cachedComplete } from './reports-ai-cache';

describe('cachedComplete: AI spend logging (F1)', () => {
  beforeEach(() => {
    completeMock.mockReset();
    createMock.mockClear();
    redisState.status = 'end';
    redisState.get.mockReset();
    redisState.set.mockReset();
  });

  it('logs spend to ai_prompt_log on a real LLM call (cache miss)', async () => {
    // status !== 'ready' forces the miss path (no Redis cache consulted).
    completeMock.mockResolvedValue({
      text: '{"ok":true}', model: 'gpt-4o-mini', usage: { inputTokens: 120, outputTokens: 30 },
    });

    const out = await cachedComplete({
      feature: 'reports:cron', system: 's', user: 'u', json: true,
      log: { userId: 'u-1', officeId: 'o-1' },
    });

    expect(out).toBe('{"ok":true}');
    expect(completeMock).toHaveBeenCalledTimes(1);
    expect(createMock).toHaveBeenCalledTimes(1);
    expect(createMock.mock.calls[0]?.[0]?.data).toMatchObject({
      userId: 'u-1', officeId: 'o-1', feature: 'reports:cron', surface: 'web',
      model: 'gpt-4o-mini', inputTokens: 120, outputTokens: 30, status: 'ok',
    });
  });

  it('defaults tokens to 0 when the provider returns no usage', async () => {
    completeMock.mockResolvedValue({ text: 'x', model: 'm', usage: undefined });

    await cachedComplete({ feature: 'reports:layout', system: 's', user: 'u', log: { userId: 'u-1', officeId: 'o-1' } });

    expect(createMock.mock.calls[0]?.[0]?.data).toMatchObject({ inputTokens: 0, outputTokens: 0, model: 'm' });
  });

  it('does not call the LLM or log spend on an exact cache hit', async () => {
    redisState.status = 'ready';
    redisState.get.mockResolvedValue('{"cached":true}');

    const out = await cachedComplete({
      feature: 'reports:cron', system: 's', user: 'u', json: true,
      log: { userId: 'u-1', officeId: 'o-1' },
    });

    expect(out).toBe('{"cached":true}');
    expect(completeMock).not.toHaveBeenCalled();
    expect(createMock).not.toHaveBeenCalled();
  });

  it('skips spend logging when no log context is provided', async () => {
    completeMock.mockResolvedValue({ text: 'x', model: 'm', usage: { inputTokens: 1, outputTokens: 1 } });

    await cachedComplete({ feature: 'reports:cron', system: 's', user: 'u' });

    expect(completeMock).toHaveBeenCalledTimes(1);
    expect(createMock).not.toHaveBeenCalled();
  });
});
