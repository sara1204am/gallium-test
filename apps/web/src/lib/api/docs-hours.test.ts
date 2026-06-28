// @vitest-environment jsdom
/**
 * `docs-hours` — `api()` wrappers for doc-types, required-doc links, and
 * beneficiary activity events/hours. Sends csrf, throws a PLAIN Error on non-OK;
 * list helpers unwrap `.rows`. We assert verb+url(+body+query)+errors.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  listDocTypes,
  createDocType,
  deleteDocType,
  listRequiredDocs,
  attachRequiredDoc,
  toggleRequiredDoc,
  detachRequiredDoc,
  requiredDocsByBeneficiary,
  listActivityEvents,
  hoursSummary,
  logActivityEvent,
  findSimilarActivity,
  listActivitiesByCenter,
  listMyActivityEvents,
  logActivityBatch,
} from './docs-hours';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status });
}

let fetchMock: ReturnType<typeof vi.fn>;
const lastUrl = () => String(fetchMock.mock.calls.at(-1)?.[0]);
const lastInit = () => fetchMock.mock.calls.at(-1)?.[1] as RequestInit;
const headers = () => lastInit().headers as Record<string, string>;

beforeEach(() => {
  fetchMock = vi.fn(() => Promise.resolve(jsonResponse({ rows: [] })));
  vi.stubGlobal('fetch', fetchMock);
  document.cookie = 'ga10_csrf=dh-csrf';
});
afterEach(() => vi.unstubAllGlobals());

describe('doc types', () => {
  it('list unwraps rows, create POSTs with csrf+body, delete DELETEs', async () => {
    fetchMock.mockImplementation(() => Promise.resolve(jsonResponse({ rows: [{ id: 't1' }] })));
    expect(await listDocTypes()).toEqual([{ id: 't1' }]);
    expect([lastUrl(), lastInit().method]).toEqual(['/api/admin/doc-types', 'GET']);
    await createDocType('N', 'D');
    expect([lastUrl(), lastInit().method]).toEqual(['/api/admin/doc-types', 'POST']);
    expect(headers()['x-csrf-token']).toBe('dh-csrf');
    expect(JSON.parse(lastInit().body as string)).toEqual({ name: 'N', description: 'D' });
    await deleteDocType('t1');
    expect([lastUrl(), lastInit().method]).toEqual(['/api/admin/doc-types/t1', 'DELETE']);
  });
});

describe('required-doc links', () => {
  it('list/attach/toggle/detach route under the parent', async () => {
    await listRequiredDocs('centers', 'c1');
    expect([lastUrl(), lastInit().method]).toEqual(['/api/admin/centers/c1/required-docs', 'GET']);
    await attachRequiredDoc('centers', 'c1', 'd1');
    expect([lastUrl(), lastInit().method]).toEqual(['/api/admin/centers/c1/required-docs', 'POST']);
    expect(JSON.parse(lastInit().body as string)).toEqual({ dmsDefId: 'd1' });
    await toggleRequiredDoc('centers', 'c1', 'l1', false);
    expect([lastUrl(), lastInit().method]).toEqual(['/api/admin/centers/c1/required-docs/l1', 'PATCH']);
    expect(JSON.parse(lastInit().body as string)).toEqual({ enabled: false });
    await detachRequiredDoc('centers', 'c1', 'l1');
    expect([lastUrl(), lastInit().method]).toEqual(['/api/admin/centers/c1/required-docs/l1', 'DELETE']);
  });
});

describe('beneficiary docs + activity events', () => {
  it('docs/events/hours GET their paths', async () => {
    await requiredDocsByBeneficiary('b 1');
    expect(lastUrl()).toBe('/api/beneficiaries/b%201/required-docs');
    await listActivityEvents('b1');
    expect(lastUrl()).toBe('/api/beneficiaries/b1/activity-events');
    fetchMock.mockImplementation(() => Promise.resolve(jsonResponse({ direct: 1, indirect: 0, total: 1 })));
    await hoursSummary('b1');
    expect(lastUrl()).toBe('/api/beneficiaries/b1/activity-events/summary');
  });

  it('logActivityEvent POSTs with body', async () => {
    await logActivityEvent('b1', { activityId: 'a1', hours: 2, hoursKind: 'direct' });
    expect([lastUrl(), lastInit().method]).toEqual(['/api/beneficiaries/b1/activity-events', 'POST']);
    expect(JSON.parse(lastInit().body as string)).toMatchObject({ activityId: 'a1', hours: 2 });
  });

  it('findSimilar + center-activities build querystrings, my-events + batch', async () => {
    await findSimilarActivity('b1', { activityId: 'a1', eventDate: '2026-01-01', hours: 1 });
    const url1 = lastUrl();
    expect(url1).toContain('/api/beneficiaries/b1/activity-events/find-similar?');
    expect(url1).toContain('activityId=a1');
    await listActivitiesByCenter('b1', 'c1');
    expect(lastUrl()).toBe('/api/beneficiaries/b1/center-activities?centerId=c1');
    await listMyActivityEvents({ limit: 5 });
    expect(lastUrl()).toBe('/api/activity-events?limit=5');
    await logActivityBatch({ activityId: 'a1', hours: 1, hoursKind: 'direct', beneficiaryIds: ['b1'] });
    expect([lastUrl(), lastInit().method]).toEqual(['/api/admin/activity-events/batch', 'POST']);
  });
});

describe('error path', () => {
  it('throws a plain Error carrying the response error', async () => {
    fetchMock.mockImplementation(() => Promise.resolve(jsonResponse({ error: 'boom' }, 500)));
    await expect(listDocTypes()).rejects.toThrow('boom');
  });
});
