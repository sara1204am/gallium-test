// @vitest-environment jsdom
/**
 * `logs` — GET-only wrappers for /api/admin/logs/*. The local `call()` is
 * read-only (no csrf) and throws ApiError on non-OK; `listAuditLogs` is a
 * list-fetcher. We assert the GET url + query of each list + the error path.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  listSystemLogs,
  listAuditLogs,
  listAppLogs,
  listAuthLogs,
  listDmsLogs,
  listAiUsageLogs,
  listCommsLogs,
  listLibraryLogs,
  listAnonymizerLogs,
  listRetentionLogs,
} from './logs';
import { ApiError } from './auth';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status });
}

let fetchMock: ReturnType<typeof vi.fn>;
const lastUrl = () => String(fetchMock.mock.calls.at(-1)?.[0]);

beforeEach(() => {
  fetchMock = vi.fn(() => Promise.resolve(jsonResponse({ rows: [], nextCursor: null })));
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

describe('log lists', () => {
  it('listSystemLogs builds a query, dropping empty values', async () => {
    await listSystemLogs({ limit: 25, userId: 'u1', endpoint: '' });
    const url = lastUrl();
    expect(url).toContain('/api/admin/logs/system?');
    expect(url).toContain('limit=25');
    expect(url).toContain('userId=u1');
    expect(url).not.toContain('endpoint=');
  });

  it('each remaining list GETs its own path', async () => {
    await listAuditLogs({ limit: 10 });
    expect(lastUrl()).toContain('/api/admin/logs/audit');
    await listAppLogs();
    expect(lastUrl()).toContain('/api/admin/logs/app?');
    await listAuthLogs();
    expect(lastUrl()).toContain('/api/admin/logs/auth?');
    await listDmsLogs();
    expect(lastUrl()).toContain('/api/admin/logs/dms?');
    await listAiUsageLogs();
    expect(lastUrl()).toContain('/api/admin/logs/ai-usage?');
    await listCommsLogs();
    expect(lastUrl()).toContain('/api/admin/logs/comms?');
    await listLibraryLogs();
    expect(lastUrl()).toContain('/api/admin/logs/library?');
    await listAnonymizerLogs();
    expect(lastUrl()).toContain('/api/admin/logs/anonymizer?');
    await listRetentionLogs();
    expect(lastUrl()).toContain('/api/admin/logs/retention?');
  });
});

describe('error path', () => {
  it('throws ApiError on non-OK', async () => {
    fetchMock.mockImplementation(() => Promise.resolve(jsonResponse({ error: { code: 'forbidden' } }, 403)));
    await expect(listSystemLogs()).rejects.toBeInstanceOf(ApiError);
    await expect(listSystemLogs()).rejects.toMatchObject({ status: 403, code: 'forbidden' });
  });
});
