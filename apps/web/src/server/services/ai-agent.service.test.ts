import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as acl from '../auth/acl';
import * as semanticCache from '../ai/semantic-cache';
import * as agentQueueModule from '../queues/agent.queue';

vi.mock('../auth/acl', () => ({ enforce: vi.fn() }));

vi.mock('../ai/semantic-cache', () => ({ semanticCacheLookup: vi.fn() }));

vi.mock('../queues/agent.queue', () => ({
  agentQueue: { add: vi.fn() },
}));

import { startAgentChat } from './ai-agent.service';
import { ForbiddenError } from '../http/errors';

const ctx = {
  requestId: 'r1',
  ip: '127.0.0.1',
  prisma: {} as never,
  prismaReplica: {} as never,
  redis: {} as never,
  qc: {} as never,
  logger: { info: vi.fn(), error: vi.fn(), child: () => ({ info: vi.fn() }) } as never,
  user: { id: 'u1', email: 'a@b.com', roles: ['admin'], officeIds: ['o1'] },
};

const agentQueue = agentQueueModule.agentQueue;

beforeEach(() => {
  vi.mocked(acl.enforce).mockReset();
  vi.mocked(semanticCache.semanticCacheLookup).mockReset();
  vi.mocked(agentQueue.add).mockReset();
});

describe('ai-agent.service — ACL', () => {
  it('throws ForbiddenError when ACL denies ai read', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(false);
    await expect(
      startAgentChat(ctx, ['viewer'], { message: 'hello', history: [], conversationId: 'c1' }),
    ).rejects.toBeInstanceOf(ForbiddenError);
  });
});

describe('ai-agent.service — semantic cache hit', () => {
  it('returns cached result without enqueueing a job', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(semanticCache.semanticCacheLookup).mockResolvedValue('cached-answer');

    const result = await startAgentChat(ctx, ['admin'], { message: 'hello', history: [], conversationId: 'c1' });

    expect(result).toEqual({ cached: true, result: 'cached-answer' });
    expect(agentQueue.add).not.toHaveBeenCalled();
  });

  it('logs cache hit info', async () => {
    const logSpy = vi.fn();
    const localCtx = { ...ctx, logger: { info: logSpy, error: vi.fn(), child: vi.fn() } as never };
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(semanticCache.semanticCacheLookup).mockResolvedValue('some result');

    await startAgentChat(localCtx, ['admin'], { message: 'hello', history: [] });

    expect(logSpy).toHaveBeenCalledWith(
      expect.objectContaining({ cacheHit: true }),
      expect.any(String),
    );
  });
});

describe('ai-agent.service — cache miss, enqueue job', () => {
  it('returns cached: false with jobId when cache misses', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(semanticCache.semanticCacheLookup).mockResolvedValue(null);
    vi.mocked(agentQueue.add).mockResolvedValue({ id: 'job-42' } as never);

    const result = await startAgentChat(ctx, ['admin'], { message: 'hello', history: [], conversationId: 'c1' });

    expect(result).toEqual({ cached: false, jobId: 'job-42' });
  });

  it('enqueues job with correct payload on cache miss', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(semanticCache.semanticCacheLookup).mockResolvedValue(null);
    vi.mocked(agentQueue.add).mockResolvedValue({ id: 'j1' } as never);

    await startAgentChat(ctx, ['admin'], { message: 'test-msg', history: [{ role: 'user', content: 'hi' }], conversationId: 'conv-1' });

    expect(agentQueue.add).toHaveBeenCalledWith(
      'agent-chat',
      expect.objectContaining({
        prompt: 'test-msg',
        userId: 'u1',
        context: expect.objectContaining({ conversationId: 'conv-1' }),
      }),
    );
  });

  it('defaults history to [] when not provided', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(semanticCache.semanticCacheLookup).mockResolvedValue(null);
    vi.mocked(agentQueue.add).mockResolvedValue({ id: 'j2' } as never);

    await startAgentChat(ctx, ['admin'], { message: 'hello', history: [] });

    expect(agentQueue.add).toHaveBeenCalledWith(
      'agent-chat',
      expect.objectContaining({
        context: expect.objectContaining({ history: [] }),
      }),
    );
  });
});
