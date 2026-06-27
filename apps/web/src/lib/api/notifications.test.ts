// @vitest-environment jsdom
/**
 * `notifications` — wrappers for /api/notifications/*. Local `call()` throws
 * ApiError; the mark-read mutations attach csrf. We assert verb+url(+query) and
 * the typed error path.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { listNotifications, markRead, markAllRead } from './notifications';
import { ApiError } from './auth';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status });
}

let fetchMock: ReturnType<typeof vi.fn>;
const lastUrl = () => String(fetchMock.mock.calls.at(-1)?.[0]);
const lastInit = () => fetchMock.mock.calls.at(-1)?.[1] as RequestInit;
const headers = () => lastInit().headers as Record<string, string>;

beforeEach(() => {
  fetchMock = vi.fn(() => Promise.resolve(jsonResponse({ items: [], total: 0, unreadCount: 0 })));
  vi.stubGlobal('fetch', fetchMock);
  document.cookie = 'ga10_csrf=nt-csrf';
});
afterEach(() => vi.unstubAllGlobals());

describe('listNotifications', () => {
  it('no opts → bare path', async () => {
    await listNotifications();
    expect(lastUrl()).toBe('/api/notifications');
  });
  it('serializes unread/limit/cursor', async () => {
    await listNotifications({ unread: true, limit: 5, cursor: 'c1' });
    const url = lastUrl();
    expect(url).toContain('/api/notifications?');
    expect(url).toContain('unread=1');
    expect(url).toContain('limit=5');
    expect(url).toContain('cursor=c1');
  });
});

describe('mutations (csrf)', () => {
  it('markRead POSTs the per-id path', async () => {
    await markRead('n 1');
    expect([lastUrl(), lastInit().method]).toEqual(['/api/notifications/n%201/read', 'POST']);
    expect(headers()['x-csrf-token']).toBe('nt-csrf');
  });
  it('markAllRead POSTs read-all', async () => {
    await markAllRead();
    expect([lastUrl(), lastInit().method]).toEqual(['/api/notifications/read-all', 'POST']);
    expect(headers()['x-csrf-token']).toBe('nt-csrf');
  });
});

describe('error path', () => {
  it('throws ApiError on non-OK', async () => {
    fetchMock.mockImplementation(() => Promise.resolve(jsonResponse({ error: { code: 'forbidden' } }, 403)));
    await expect(listNotifications()).rejects.toBeInstanceOf(ApiError);
    await expect(listNotifications()).rejects.toMatchObject({ status: 403, code: 'forbidden' });
  });
});
