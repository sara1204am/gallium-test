// @vitest-environment jsdom
/**
 * `ai` — single POST wrapper for /api/ai/suggest. Attaches the csrf header and
 * throws ApiError on non-OK. We assert verb+url+body+csrf and the error path.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { suggest } from './ai';
import { ApiError } from './auth';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status });
}

let fetchMock: ReturnType<typeof vi.fn>;
const lastUrl = () => String(fetchMock.mock.calls.at(-1)?.[0]);
const lastInit = () => fetchMock.mock.calls.at(-1)?.[1] as RequestInit;
const headers = () => lastInit().headers as Record<string, string>;

beforeEach(() => {
  fetchMock = vi.fn(() => Promise.resolve(jsonResponse({ suggestions: [] })));
  vi.stubGlobal('fetch', fetchMock);
  document.cookie = 'ga10_csrf=ai-csrf';
});
afterEach(() => vi.unstubAllGlobals());

it('suggest POSTs the input with csrf, returns parsed result', async () => {
  fetchMock.mockImplementation(() =>
    Promise.resolve(jsonResponse({ suggestions: [{ value: 'x', confidence: 0.9 }] })),
  );
  const r = await suggest({ fieldKey: 'k', fieldType: 'text' });
  expect([lastUrl(), lastInit().method]).toEqual(['/api/ai/suggest', 'POST']);
  expect(headers()['x-csrf-token']).toBe('ai-csrf');
  expect(JSON.parse(lastInit().body as string)).toMatchObject({ fieldKey: 'k', fieldType: 'text' });
  expect(r.suggestions[0]).toEqual({ value: 'x', confidence: 0.9 });
});

it('throws ApiError on non-OK', async () => {
  fetchMock.mockImplementation(() => Promise.resolve(jsonResponse({ error: { code: 'rate_limited' } }, 429)));
  await expect(suggest({ fieldKey: 'k', fieldType: 'text' })).rejects.toBeInstanceOf(ApiError);
  await expect(suggest({ fieldKey: 'k', fieldType: 'text' })).rejects.toMatchObject({ status: 429, code: 'rate_limited' });
});
