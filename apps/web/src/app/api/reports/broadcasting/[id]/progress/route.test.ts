import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

// ── harness mocks (mirrors app/api/**/route.test.ts) ──────────────────────────
// This route uses the standalone `requireAuth(req)` (NOT the withAuth wrapper)
// and returns a Server-Sent-Events stream. Mock requireAuth, the progress
// service, and the ioredis subscriber it constructs.
const requireAuth = vi.fn();
vi.mock('@/server/http/with-auth', () => ({ requireAuth: (...a: unknown[]) => requireAuth(...a) }));

const getBroadcastProgress = vi.fn();
vi.mock('@/server/services/report-broadcasting.service', () => ({
  getBroadcastProgress: (...a: unknown[]) => getBroadcastProgress(...a),
}));

// ioredis subscriber stub — start() may construct one; keep it inert.
const subscribe = vi.fn().mockResolvedValue(undefined);
const unsubscribe = vi.fn().mockResolvedValue(undefined);
const on = vi.fn();
const disconnect = vi.fn();
vi.mock('ioredis', () => ({
  default: vi.fn().mockImplementation(() => ({ subscribe, unsubscribe, on, disconnect })),
}));

const ID = 'bc-1';
const params = Promise.resolve({ id: ID });

async function callGet(): Promise<Response> {
  const { GET } = await import('./route');
  return GET(new NextRequest(`http://localhost/api/reports/broadcasting/${ID}/progress`), { params });
}

// Read the first SSE chunk emitted by the stream.
async function firstChunk(res: Response): Promise<string> {
  const reader = res.body!.getReader();
  const { value } = await reader.read();
  await reader.cancel();
  return new TextDecoder().decode(value);
}

describe('GET /api/reports/broadcasting/[id]/progress', () => {
  beforeEach(() => {
    requireAuth.mockReset().mockResolvedValue({ sub: 'user-1' });
    getBroadcastProgress.mockReset();
    subscribe.mockClear();
    on.mockClear();
  });

  it('throws Unauthorized (401) when auth fails', async () => {
    requireAuth.mockRejectedValue(new Error('no token'));
    await expect(callGet()).rejects.toMatchObject({ status: 401, code: 'token_missing' });
  });

  it('returns an SSE stream that emits the current state immediately', async () => {
    getBroadcastProgress.mockResolvedValue({
      status: 'running', sentCount: 1, failedCount: 0, totalCount: 10,
    });
    const res = await callGet();
    expect(res.status).toBe(200);
    expect(res.headers.get('Content-Type')).toBe('text/event-stream');
    const chunk = await firstChunk(res);
    expect(chunk).toContain('"broadcastId":"bc-1"');
    expect(chunk).toContain('"sentCount":1');
    expect(chunk).toContain('"done":false');
  });

  it('emits a final done event and closes when the broadcast is already finished', async () => {
    getBroadcastProgress.mockResolvedValue({
      status: 'done', sentCount: 10, failedCount: 0, totalCount: 10,
    });
    const res = await callGet();
    const chunk = await firstChunk(res);
    expect(chunk).toContain('"done":true');
    // Already terminal → no Redis subscription created.
    expect(subscribe).not.toHaveBeenCalled();
  });

  it('subscribes to Redis pub/sub while the broadcast is still running', async () => {
    getBroadcastProgress.mockResolvedValue({
      status: 'running', sentCount: 0, failedCount: 0, totalCount: 5,
    });
    const res = await callGet();
    await firstChunk(res);
    // The stream start() awaits subscribe() before emitting from on('message').
    await Promise.resolve();
    expect(subscribe).toHaveBeenCalledWith(`broadcast:${ID}`);
  });
});
