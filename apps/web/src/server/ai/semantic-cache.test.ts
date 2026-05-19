import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as embeddingModule from './embedding';

vi.mock('./embedding', () => ({
  embed: vi.fn(),
  embedBatch: vi.fn(),
  fmtVector: vi.fn(),
}));

const mockHgetall = vi.fn();
const mockHset = vi.fn();
const mockHlen = vi.fn();
const mockHdel = vi.fn();

vi.mock('../redis', () => ({
  redis: {
    hgetall: (...args: unknown[]) => mockHgetall(...args),
    hset: (...args: unknown[]) => mockHset(...args),
    hlen: (...args: unknown[]) => mockHlen(...args),
    hdel: (...args: unknown[]) => mockHdel(...args),
  },
}));

import { semanticCacheLookup, semanticCacheStore } from './semantic-cache';

beforeEach(() => {
  vi.clearAllMocks();
  mockHgetall.mockResolvedValue({});
  mockHset.mockResolvedValue(1);
  mockHlen.mockResolvedValue(0);
  mockHdel.mockResolvedValue(0);
});

describe('semanticCacheLookup', () => {
  it('returns null when cache is empty', async () => {
    vi.mocked(embeddingModule.embed).mockResolvedValue([1, 0, 0]);
    mockHgetall.mockResolvedValue({});
    const result = await semanticCacheLookup('hello world');
    expect(result).toBeNull();
  });

  it('returns cached response when similarity exceeds threshold', async () => {
    const vector = [1, 0, 0];
    vi.mocked(embeddingModule.embed).mockResolvedValue(vector);

    const entry = { embedding: [1, 0, 0], response: 'cached answer', ts: Date.now() };
    mockHgetall.mockResolvedValue({ entry1: JSON.stringify(entry) });

    const result = await semanticCacheLookup('hello world');
    expect(result).toBe('cached answer');
  });

  it('returns null when similarity is below threshold', async () => {
    vi.mocked(embeddingModule.embed).mockResolvedValue([1, 0, 0]);

    const entry = { embedding: [0, 1, 0], response: 'unrelated answer', ts: Date.now() };
    mockHgetall.mockResolvedValue({ entry1: JSON.stringify(entry) });

    const result = await semanticCacheLookup('hello world');
    expect(result).toBeNull();
  });

  it('skips expired entries', async () => {
    vi.mocked(embeddingModule.embed).mockResolvedValue([1, 0, 0]);

    const expiredEntry = {
      embedding: [1, 0, 0],
      response: 'old answer',
      ts: Date.now() - 7_200_000, // 2 hours ago
    };
    mockHgetall.mockResolvedValue({ entry1: JSON.stringify(expiredEntry) });

    const result = await semanticCacheLookup('hello world');
    expect(result).toBeNull();
  });
});

describe('semanticCacheStore', () => {
  it('writes entry to Redis hash', async () => {
    vi.mocked(embeddingModule.embed).mockResolvedValue([1, 0, 0]);
    mockHlen.mockResolvedValue(0);

    await semanticCacheStore('test query', 'test response');
    expect(mockHset).toHaveBeenCalledOnce();
    const [key, , value] = mockHset.mock.calls[0] as [string, string, string];
    expect(key).toBe('ai:semantic:cache');
    const stored = JSON.parse(value) as { embedding: number[]; response: string; ts: number };
    expect(stored.response).toBe('test response');
    expect(stored.embedding).toEqual([1, 0, 0]);
  });

  it('evicts oldest entries when at capacity', async () => {
    vi.mocked(embeddingModule.embed).mockResolvedValue([1, 0, 0]);
    mockHlen.mockResolvedValue(200);

    const staleEntries: Record<string, string> = {};
    for (let i = 0; i < 200; i++) {
      staleEntries[`entry${i}`] = JSON.stringify({ embedding: [0, 0, 1], response: 'old', ts: i });
    }
    mockHgetall.mockResolvedValue(staleEntries);

    await semanticCacheStore('new query', 'new response');
    expect(mockHdel).toHaveBeenCalled();
    expect(mockHset).toHaveBeenCalled();
  });
});
