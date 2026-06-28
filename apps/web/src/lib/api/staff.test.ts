// @vitest-environment jsdom
/**
 * `staff` — single GET wrapper for /api/staff/assignable. Local `call()` throws
 * ApiError on non-OK. We assert the url+query and the typed error path.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { listAssignableWorkers } from './staff';
import { ApiError } from './auth';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status });
}

let fetchMock: ReturnType<typeof vi.fn>;
const lastUrl = () => String(fetchMock.mock.calls.at(-1)?.[0]);
const lastInit = () => fetchMock.mock.calls.at(-1)?.[1] as RequestInit;

beforeEach(() => {
  fetchMock = vi.fn(() => Promise.resolve(jsonResponse([])));
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

it('listAssignableWorkers GETs the office-scoped path', async () => {
  fetchMock.mockImplementation(() => Promise.resolve(jsonResponse([{ id: 'u1', name: 'A' }])));
  const r = await listAssignableWorkers('o 1');
  expect([lastUrl(), lastInit().method]).toEqual(['/api/staff/assignable?officeId=o%201', 'GET']);
  expect(r).toEqual([{ id: 'u1', name: 'A' }]);
});

it('throws ApiError on non-OK', async () => {
  fetchMock.mockImplementation(() => Promise.resolve(jsonResponse({ error: { code: 'forbidden' } }, 403)));
  await expect(listAssignableWorkers('o1')).rejects.toBeInstanceOf(ApiError);
  await expect(listAssignableWorkers('o1')).rejects.toMatchObject({ status: 403, code: 'forbidden' });
});
