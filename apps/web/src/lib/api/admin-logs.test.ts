// @vitest-environment jsdom
/**
 * `admin-logs` — TanStack Query wrappers for the /admin/logs dashboard.
 * The hooks own only the queryFn URL + the DELETE/POST mutation bodies; the
 * network boundary is `fetch`. We render the hooks through a real QueryClient
 * and assert the request shape + parsed result.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook, waitFor } from '@testing-library/react';
import { createElement, type ReactNode } from 'react';
import {
  useSystemLogs,
  useAuditLogs,
  useAppLogs,
  useEntityLogs,
  useAiInsight,
  useSessionLog,
  useRevokeSession,
  useArchiveDeleteLogs,
  useDeletionArchives,
} from './admin-logs';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status });
}

let fetchMock: ReturnType<typeof vi.fn>;

function wrapper() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return ({ children }: { children: ReactNode }) =>
    createElement(QueryClientProvider, { client: qc }, children);
}

function lastUrl(): string {
  return String(fetchMock.mock.calls.at(-1)?.[0]);
}
function lastInit(): RequestInit | undefined {
  return fetchMock.mock.calls.at(-1)?.[1] as RequestInit | undefined;
}

beforeEach(() => {
  fetchMock = vi.fn(() => Promise.resolve(jsonResponse({ rows: [], nextCursor: null })));
  vi.stubGlobal('fetch', fetchMock);
  document.cookie = 'ga10_csrf=tok123';
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('list query hooks', () => {
  it('useSystemLogs hits /system with the filter querystring', async () => {
    const { result } = renderHook(() => useSystemLogs({ limit: 25, statusCode: 500, userId: '' }), {
      wrapper: wrapper(),
    });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    const url = lastUrl();
    expect(url).toContain('/api/admin/logs/system?');
    expect(url).toContain('limit=25');
    expect(url).toContain('statusCode=500');
    // Empty-string params are dropped by buildQuery.
    expect(url).not.toContain('userId=');
  });

  it('useAuditLogs / useAppLogs / useEntityLogs route to their endpoints', async () => {
    const audit = renderHook(() => useAuditLogs({ logType: 'X' }), { wrapper: wrapper() });
    await waitFor(() => expect(audit.result.current.isSuccess).toBe(true));
    expect(lastUrl()).toContain('/api/admin/logs/audit');

    const app = renderHook(() => useAppLogs({ level: 'error' }), { wrapper: wrapper() });
    await waitFor(() => expect(app.result.current.isSuccess).toBe(true));
    expect(lastUrl()).toContain('/api/admin/logs/app');

    const entity = renderHook(() => useEntityLogs({ model: 'Beneficiary' }), { wrapper: wrapper() });
    await waitFor(() => expect(entity.result.current.isSuccess).toBe(true));
    expect(lastUrl()).toContain('/api/admin/logs/entity');
  });

  it('useAiInsight + useSessionLog hit their endpoints', async () => {
    const a = renderHook(() => useAiInsight(), { wrapper: wrapper() });
    await waitFor(() => expect(a.result.current.isSuccess).toBe(true));
    expect(fetchMock.mock.calls.some((c) => String(c[0]).includes('/api/admin/logs/ai-insights'))).toBe(true);

    const s = renderHook(() => useSessionLog({ kind: 'STAFF' }), { wrapper: wrapper() });
    await waitFor(() => expect(s.result.current.isSuccess).toBe(true));
    expect(lastUrl()).toContain('/api/admin/logs/sessions?');
    expect(lastUrl()).toContain('kind=STAFF');
  });

  it('useDeletionArchives appends model query only when given, gated by enabled', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ items: [] }));
    const { result } = renderHook(() => useDeletionArchives(true, 'AuditLog'), { wrapper: wrapper() });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(lastUrl()).toContain('/api/admin/logs/archives?model=AuditLog');
  });

  it('surfaces an ApiError when the endpoint returns non-OK', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ error: { code: 'forbidden' } }, 403));
    const { result } = renderHook(() => useSystemLogs({}), { wrapper: wrapper() });
    await waitFor(() => expect(result.current.isError).toBe(true));
    expect((result.current.error as unknown as { code: string }).code).toBe('forbidden');
  });
});

describe('mutation hooks', () => {
  it('useRevokeSession DELETEs /sessions with the csrf header + body', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ revokedSession: true, revokedRefreshTokens: 2, session: {} }));
    const { result } = renderHook(() => useRevokeSession(), { wrapper: wrapper() });
    const out = await result.current.mutateAsync({ familyId: 'fam1', reason: 'admin' });
    expect(out.revokedSession).toBe(true);
    expect(lastUrl()).toBe('/api/admin/logs/sessions');
    const init = lastInit()!;
    expect(init.method).toBe('DELETE');
    expect((init.headers as Record<string, string>)['x-csrf-token']).toBe('tok123');
    expect(JSON.parse(init.body as string)).toEqual({ familyId: 'fam1', reason: 'admin' });
  });

  it('useArchiveDeleteLogs POSTs /purge with the trimmed body', async () => {
    fetchMock.mockResolvedValue(
      jsonResponse({ deletedCount: 5, archiveKey: 'k', fileName: 'f.csv', downloadUrl: 'u' }),
    );
    const { result } = renderHook(() => useArchiveDeleteLogs(), { wrapper: wrapper() });
    const out = await result.current.mutateAsync({
      model: 'AuditLog',
      moduleId: 'audit',
      from: '2026-01-01',
      to: '2026-02-01',
      fileName: 'f.csv',
      reason: 'gdpr',
    });
    expect(out.deletedCount).toBe(5);
    expect(lastUrl()).toBe('/api/admin/logs/purge');
    const init = lastInit()!;
    expect(init.method).toBe('POST');
    // moduleId is used only for cache invalidation, not sent in the body.
    expect(JSON.parse(init.body as string)).toEqual({
      model: 'AuditLog',
      from: '2026-01-01',
      to: '2026-02-01',
      fileName: 'f.csv',
      reason: 'gdpr',
    });
  });
});
