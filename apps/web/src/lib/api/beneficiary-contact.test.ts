// @vitest-environment jsdom
/**
 * `beneficiary-contact` — `call()` wrappers for /api/beneficiaries/:id/contacts.
 * Sends csrf, throws a PLAIN Error on non-OK; `upsertContact` POSTs (no id) or
 * PATCHes (with id). We assert verb+url(+body)+errors.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { listContacts, upsertContact, deleteContact } from './beneficiary-contact';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status });
}

let fetchMock: ReturnType<typeof vi.fn>;
const lastUrl = () => String(fetchMock.mock.calls.at(-1)?.[0]);
const lastInit = () => fetchMock.mock.calls.at(-1)?.[1] as RequestInit;
const headers = () => lastInit().headers as Record<string, string>;

const input = { firstName: 'A', lastName: 'B', relationship: 'parent', primaryContact: true };

beforeEach(() => {
  fetchMock = vi.fn(() => Promise.resolve(jsonResponse({ rows: [] })));
  vi.stubGlobal('fetch', fetchMock);
  document.cookie = 'ga10_csrf=ct-csrf';
});
afterEach(() => vi.unstubAllGlobals());

describe('contacts', () => {
  it('listContacts GETs + unwraps rows', async () => {
    fetchMock.mockImplementation(() => Promise.resolve(jsonResponse({ rows: [{ id: 'c1' }] })));
    const r = await listContacts('b 1');
    expect([lastUrl(), lastInit().method]).toEqual(['/api/beneficiaries/b%201/contacts', 'GET']);
    expect(r).toEqual([{ id: 'c1' }]);
  });

  it('upsertContact POSTs when no id', async () => {
    await upsertContact('b1', input);
    expect([lastUrl(), lastInit().method]).toEqual(['/api/beneficiaries/b1/contacts', 'POST']);
    expect(headers()['x-csrf-token']).toBe('ct-csrf');
    expect(JSON.parse(lastInit().body as string)).toMatchObject({ firstName: 'A' });
  });

  it('upsertContact PATCHes when id present', async () => {
    await upsertContact('b1', input, 'c 1');
    expect([lastUrl(), lastInit().method]).toEqual(['/api/beneficiaries/b1/contacts/c%201', 'PATCH']);
  });

  it('deleteContact DELETEs (no body)', async () => {
    await deleteContact('b1', 'c1');
    expect([lastUrl(), lastInit().method]).toEqual(['/api/beneficiaries/b1/contacts/c1', 'DELETE']);
    expect(lastInit().body).toBeUndefined();
  });
});

describe('error path', () => {
  it('throws a plain Error carrying the response error', async () => {
    fetchMock.mockImplementation(() => Promise.resolve(jsonResponse({ error: 'boom' }, 500)));
    await expect(listContacts('b1')).rejects.toThrow('boom');
  });
});
