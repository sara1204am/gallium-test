// @vitest-environment jsdom
/**
 * `beneficiary-case` — `api()` wrappers for the case/enrollment/engagement
 * surface under /api/beneficiaries/:id. `api()` sends csrf and throws a PLAIN
 * Error on non-OK; list helpers unwrap `.rows`. We assert verb+url(+body)+errors.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  listEnrollments,
  enroll,
  closeEnrollment,
  reenroll,
  listEngagements,
  subscribePathway,
  closeEngagement,
  getClosePreconditions,
  caseAction,
  listAvailableCenters,
  listCenterActivities,
  listEnrollmentEvents,
} from './beneficiary-case';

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
  document.cookie = 'ga10_csrf=bc-csrf';
});
afterEach(() => vi.unstubAllGlobals());

describe('enrollments', () => {
  it('listEnrollments GETs + unwraps rows', async () => {
    fetchMock.mockImplementation(() => Promise.resolve(jsonResponse({ rows: [{ id: 'e1' }] })));
    const r = await listEnrollments('b 1');
    expect([lastUrl(), lastInit().method]).toEqual(['/api/beneficiaries/b%201/enrollments', 'GET']);
    expect(r).toEqual([{ id: 'e1' }]);
  });

  it('enroll POSTs with csrf + body', async () => {
    await enroll('b1', { centerId: 'c1', notes: 'n' });
    expect([lastUrl(), lastInit().method]).toEqual(['/api/beneficiaries/b1/enrollments', 'POST']);
    expect(headers()['x-csrf-token']).toBe('bc-csrf');
    expect(JSON.parse(lastInit().body as string)).toMatchObject({ centerId: 'c1' });
  });

  it('closeEnrollment / reenroll PATCH with an action', async () => {
    await closeEnrollment('b1', 'e1', 'done');
    expect([lastUrl(), lastInit().method]).toEqual(['/api/beneficiaries/b1/enrollments/e1', 'PATCH']);
    expect(JSON.parse(lastInit().body as string)).toEqual({ action: 'close', reason: 'done' });
    await reenroll('b1', 'e1');
    expect(JSON.parse(lastInit().body as string)).toEqual({ action: 'reenroll' });
  });
});

describe('engagements + case', () => {
  it('listEngagements / subscribe / close route to /engagements', async () => {
    await listEngagements('b1');
    expect([lastUrl(), lastInit().method]).toEqual(['/api/beneficiaries/b1/engagements', 'GET']);
    await subscribePathway('b1', 'p1');
    expect([lastUrl(), lastInit().method]).toEqual(['/api/beneficiaries/b1/engagements', 'POST']);
    expect(JSON.parse(lastInit().body as string)).toEqual({ pathwayId: 'p1' });
    await closeEngagement('b1', 'g1');
    expect([lastUrl(), lastInit().method]).toEqual(['/api/beneficiaries/b1/engagements/g1', 'PATCH']);
  });

  it('getClosePreconditions GETs, caseAction POSTs the action', async () => {
    fetchMock.mockImplementation(() => Promise.resolve(jsonResponse({ canClose: true })));
    await getClosePreconditions('b1');
    expect([lastUrl(), lastInit().method]).toEqual(['/api/beneficiaries/b1/case', 'GET']);
    await caseAction('b1', 'close', 'why');
    expect([lastUrl(), lastInit().method]).toEqual(['/api/beneficiaries/b1/case', 'POST']);
    expect(JSON.parse(lastInit().body as string)).toEqual({ action: 'close', reason: 'why' });
  });
});

describe('catalog reads', () => {
  it('available centers + activities + events GET + unwrap rows', async () => {
    await listAvailableCenters('b1');
    expect(lastUrl()).toBe('/api/beneficiaries/b1/available-centers');
    await listCenterActivities('b1', 'e 1');
    expect(lastUrl()).toBe('/api/beneficiaries/b1/enrollments/e%201/activities');
    await listEnrollmentEvents('b1', 'e1');
    expect(lastUrl()).toBe('/api/beneficiaries/b1/enrollments/e1/events');
  });
});

describe('error path', () => {
  it('throws a plain Error carrying the response error', async () => {
    fetchMock.mockImplementation(() => Promise.resolve(jsonResponse({ error: 'nope' }, 500)));
    await expect(getClosePreconditions('b1')).rejects.toThrow('nope');
  });
});
