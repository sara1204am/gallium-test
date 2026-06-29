// @vitest-environment jsdom
/**
 * `beneficiary-detail` API client — notes, alerts, form assignments + approval,
 * pending validations, and history under `/api/beneficiaries/:id/*`.
 *
 * Private `call()` over global `fetch`: JSON content-type, optional
 * `x-csrf-token`. Several wrappers unwrap a `{ rows }` envelope. We mock `fetch`
 * and assert method + URL (+ body) plus the unwrap and error path.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import * as bd from './beneficiary-detail';
import { ApiError } from './client';

type FetchMock = ReturnType<typeof vi.fn>;

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

function mockFetchOnce(body: unknown, status?: number): FetchMock {
  const fn = vi.fn(() => Promise.resolve(jsonResponse(body, status)));
  vi.stubGlobal('fetch', fn);
  return fn;
}

function lastCall(fn: FetchMock): { url: string; init: RequestInit } {
  const [url, init] = fn.mock.calls.at(-1) as [string, RequestInit];
  return { url, init: init ?? {} };
}

beforeEach(() => {
  document.cookie = 'ga10_csrf=csrf-bd';
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe('notes', () => {
  it('listNotes unwraps the { rows } envelope', async () => {
    const rows = [{ id: 'n1' }];
    const fetchMock = mockFetchOnce({ rows });
    await expect(bd.listNotes('b1')).resolves.toEqual(rows);
    const { url, init } = lastCall(fetchMock);
    expect(url).toBe('/api/beneficiaries/b1/notes');
    expect(init.method).toBe('GET');
  });

  it('createNote POSTs JSON with the csrf header', async () => {
    const fetchMock = mockFetchOnce({ id: 'n1' });
    await bd.createNote('b1', { body: 'hi', color: 'blue' });
    const { url, init } = lastCall(fetchMock);
    expect(url).toBe('/api/beneficiaries/b1/notes');
    expect(init.method).toBe('POST');
    expect(init.body).toBe(JSON.stringify({ body: 'hi', color: 'blue' }));
    expect((init.headers as Record<string, string>)['x-csrf-token']).toBe('csrf-bd');
  });

  it('updateNote PATCHes the encoded note id', async () => {
    const fetchMock = mockFetchOnce({ id: 'n 1' });
    await bd.updateNote('b1', 'n 1', { x: 10 });
    const { url, init } = lastCall(fetchMock);
    expect(url).toBe('/api/beneficiaries/b1/notes/n%201');
    expect(init.method).toBe('PATCH');
  });

  it('deleteNote DELETEs and returns { ok }', async () => {
    const fetchMock = mockFetchOnce({ ok: true });
    await expect(bd.deleteNote('b1', 'n1')).resolves.toEqual({ ok: true });
    expect(lastCall(fetchMock).init.method).toBe('DELETE');
  });

  it('bulkPositionNotes wraps the notes in the body and unwraps rows', async () => {
    const rows = [{ id: 'n1' }];
    const fetchMock = mockFetchOnce({ rows });
    const notes = [{ id: 'n1', x: 1, y: 2 }];
    await expect(bd.bulkPositionNotes('b1', notes)).resolves.toEqual(rows);
    const { url, init } = lastCall(fetchMock);
    expect(url).toBe('/api/beneficiaries/b1/notes/bulk-position');
    expect(init.body).toBe(JSON.stringify({ notes }));
  });
});

describe('alerts', () => {
  it('listBeneficiaryAlerts unwraps rows', async () => {
    const rows = [{ id: 'a1' }];
    mockFetchOnce({ rows });
    await expect(bd.listBeneficiaryAlerts('b1')).resolves.toEqual(rows);
  });

  it('createBeneficiaryAlert POSTs the payload', async () => {
    const fetchMock = mockFetchOnce({ id: 'a1' });
    const payload = {
      title: 'T', content: 'C', priority: 1, type: 0,
      recipients: [{ type: 'all' as const }],
    };
    await bd.createBeneficiaryAlert('b1', payload);
    const { url, init } = lastCall(fetchMock);
    expect(url).toBe('/api/beneficiaries/b1/alerts');
    expect(init.body).toBe(JSON.stringify(payload));
  });
});

describe('form assignments + approval workflow', () => {
  it('assignForm POSTs the form/due payload', async () => {
    const fetchMock = mockFetchOnce({ id: 'asg1' });
    await bd.assignForm('b1', { formDefinitionId: 'fd1', dueAt: null });
    const { url, init } = lastCall(fetchMock);
    expect(url).toBe('/api/beneficiaries/b1/forms');
    expect(init.body).toBe(JSON.stringify({ formDefinitionId: 'fd1', dueAt: null }));
  });

  it('completeAssignment PATCHes status=completed', async () => {
    const fetchMock = mockFetchOnce({ ok: true });
    await bd.completeAssignment('b1', 'asg1');
    const { url, init } = lastCall(fetchMock);
    expect(url).toBe('/api/beneficiaries/b1/forms/asg1');
    expect(init.method).toBe('PATCH');
    expect(init.body).toBe(JSON.stringify({ status: 'completed' }));
  });

  it('submitFormApproval POSTs values to the submit endpoint', async () => {
    const fetchMock = mockFetchOnce({ responseId: 'r1', formStatus: 'pending_approval' });
    await bd.submitFormApproval('b1', 'asg1', { q1: 'a' });
    const { url, init } = lastCall(fetchMock);
    expect(url).toBe('/api/beneficiaries/b1/forms/asg1/submit');
    expect(init.body).toBe(JSON.stringify({ values: { q1: 'a' } }));
  });

  it('rejectFormAssignment POSTs the reason', async () => {
    const fetchMock = mockFetchOnce({ ok: true });
    await bd.rejectFormAssignment('b1', 'asg1', 'bad data');
    const { url, init } = lastCall(fetchMock);
    expect(url).toBe('/api/beneficiaries/b1/forms/asg1/reject');
    expect(init.body).toBe(JSON.stringify({ reason: 'bad data' }));
  });

  it('mintAssignmentToken POSTs an empty body', async () => {
    const fetchMock = mockFetchOnce({ url: 'https://x' });
    await bd.mintAssignmentToken('b1', 'asg1');
    const { url, init } = lastCall(fetchMock);
    expect(url).toBe('/api/beneficiaries/b1/forms/asg1/token');
    expect(init.body).toBe('{}');
  });
});

describe('pending validations + history (query building)', () => {
  it('listPendingValidations appends the limit query', async () => {
    const fetchMock = mockFetchOnce({ rows: [] });
    await bd.listPendingValidations({ limit: 5 });
    expect(lastCall(fetchMock).url).toBe('/api/forms/pending-validation?limit=5');
  });

  it('listPendingValidations omits the query when no limit', async () => {
    const fetchMock = mockFetchOnce({ rows: [] });
    await bd.listPendingValidations();
    expect(lastCall(fetchMock).url).toBe('/api/forms/pending-validation');
  });

  it('listHistory defaults the limit to 30 and forwards a cursor', async () => {
    const fetchMock = mockFetchOnce({ rows: [], nextCursor: null });
    await bd.listHistory('b1', { cursor: 'cur-1' });
    const { url } = lastCall(fetchMock);
    expect(url).toContain('/api/beneficiaries/b1/history?');
    expect(url).toContain('limit=30');
    expect(url).toContain('cursor=cur-1');
  });
});

describe('error path', () => {
  it('throws ApiError with the server code', async () => {
    mockFetchOnce({ error: { code: 'forbidden' } }, 403);
    await expect(bd.listNotes('b1')).rejects.toMatchObject({ status: 403, code: 'forbidden' });
    mockFetchOnce({ error: { code: 'forbidden' } }, 403);
    await expect(bd.listNotes('b1')).rejects.toBeInstanceOf(ApiError);
  });
});
