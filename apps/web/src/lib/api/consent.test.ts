// @vitest-environment jsdom
/**
 * `consent` — thin fetch wrappers for /api/admin/consent/*. Tests assert the
 * method+URL+body, that CSRF mutations echo the ga10_csrf cookie, querystring
 * building, and that non-OK responses throw a typed ApiError.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  listConsentAgreements,
  getConsentAgreement,
  createConsentAgreement,
  setConsentActive,
  bumpAgreement,
  upsertTranslation,
  setDefaultTranslation,
  deleteTranslation,
  recordAcceptance,
  listAcceptances,
  exportAcceptancesCSV,
  listPending,
  acceptStaffConsent,
  aiDraftAgreement,
  aiImproveContent,
  aiAuditContent,
  aiTranslateContent,
} from './consent';
import { ApiError } from './auth';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status });
}

let fetchMock: ReturnType<typeof vi.fn>;
const lastUrl = () => String(fetchMock.mock.calls.at(-1)?.[0]);
const lastInit = () => fetchMock.mock.calls.at(-1)?.[1] as RequestInit;
const headers = () => lastInit().headers as Record<string, string>;

beforeEach(() => {
  fetchMock = vi.fn(() => Promise.resolve(jsonResponse({ ok: true })));
  vi.stubGlobal('fetch', fetchMock);
  document.cookie = 'ga10_csrf=csrf-xyz';
});
afterEach(() => vi.unstubAllGlobals());

describe('reads', () => {
  it('listConsentAgreements appends audience only when set', async () => {
    await listConsentAgreements();
    expect(lastUrl()).toBe('/api/admin/consent');
    await listConsentAgreements('subject');
    expect(lastUrl()).toBe('/api/admin/consent?audience=subject');
  });

  it('getConsentAgreement / listPending build the id path', async () => {
    await getConsentAgreement('a1');
    expect(lastUrl()).toBe('/api/admin/consent/a1');
    await listPending('a1');
    expect(lastUrl()).toBe('/api/admin/consent/a1/pending');
  });

  it('listAcceptances serializes the filter querystring', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ rows: [], nextCursor: null }));
    const out = await listAcceptances('a1', { subjectType: 'user', search: 'jo', limit: 10 });
    expect(out).toEqual({ rows: [], nextCursor: null });
    const url = lastUrl();
    expect(url).toContain('/api/admin/consent/a1/acceptances?');
    expect(url).toContain('subjectType=user');
    expect(url).toContain('search=jo');
    expect(url).toContain('limit=10');
  });

  it('exportAcceptancesCSV returns the blob', async () => {
    fetchMock.mockResolvedValue(new Response('a,b', { status: 200 }));
    const blob = await exportAcceptancesCSV('a1', { dateFrom: '2026-01-01' });
    // Cross-realm Blob (undici Response vs jsdom global) → assert on contents.
    await expect(blob.text()).resolves.toBe('a,b');
    expect(lastUrl()).toContain('/api/admin/consent/a1/acceptances/export?dateFrom=2026-01-01');
  });
});

describe('mutations send CSRF + correct verb', () => {
  it('createConsentAgreement POSTs with body + csrf header', async () => {
    await createConsentAgreement({ versionId: 'v1', audience: 'staff' });
    expect(lastUrl()).toBe('/api/admin/consent');
    expect(lastInit().method).toBe('POST');
    expect(headers()['x-csrf-token']).toBe('csrf-xyz');
    expect(JSON.parse(lastInit().body as string)).toEqual({ versionId: 'v1', audience: 'staff' });
  });

  it('setConsentActive PUTs isActive', async () => {
    await setConsentActive('a1', false);
    expect(lastUrl()).toBe('/api/admin/consent/a1');
    expect(lastInit().method).toBe('PUT');
    expect(JSON.parse(lastInit().body as string)).toEqual({ isActive: false });
  });

  it('bumpAgreement POSTs /bump', async () => {
    await bumpAgreement('a1');
    expect(lastUrl()).toBe('/api/admin/consent/a1/bump');
    expect(lastInit().method).toBe('POST');
  });

  it('upsertTranslation POSTs translations', async () => {
    await upsertTranslation('a1', { lang: 'es', defaultLang: true, title: 'T', content: 'C' });
    expect(lastUrl()).toBe('/api/admin/consent/a1/translations');
    expect(lastInit().method).toBe('POST');
  });

  it('setDefaultTranslation PATCHes the translation path', async () => {
    await setDefaultTranslation('a1', 't1');
    expect(lastUrl()).toBe('/api/admin/consent/a1/translations/t1');
    expect(lastInit().method).toBe('PATCH');
  });

  it('deleteTranslation DELETEs the translation path', async () => {
    await deleteTranslation('a1', 't1');
    expect(lastUrl()).toBe('/api/admin/consent/a1/translations/t1');
    expect(lastInit().method).toBe('DELETE');
  });

  it('recordAcceptance POSTs /accept', async () => {
    await recordAcceptance('a1', { subjectType: 'beneficiary', subjectId: 'b1', translationId: 't1' });
    expect(lastUrl()).toBe('/api/admin/consent/a1/accept');
    expect(JSON.parse(lastInit().body as string)).toMatchObject({ subjectId: 'b1' });
  });

  it('acceptStaffConsent POSTs the user gate', async () => {
    await acceptStaffConsent();
    expect(lastUrl()).toBe('/api/user/consent/accept');
    expect(lastInit().method).toBe('POST');
  });

  it('AI helpers hit their endpoints', async () => {
    await aiDraftAgreement({ prompt: 'p', lang: 'en' });
    expect(lastUrl()).toBe('/api/admin/consent/ai/draft');
    await aiImproveContent({ content: 'c', lang: 'en' });
    expect(lastUrl()).toBe('/api/admin/consent/ai/improve');
    await aiAuditContent({ content: 'c' });
    expect(lastUrl()).toBe('/api/admin/consent/ai/audit');
    await aiTranslateContent({ content: 'c', sourceLang: 'en', targetLang: 'es' });
    expect(lastUrl()).toBe('/api/admin/consent/ai/translate');
  });
});

describe('error path', () => {
  it('throws ApiError with the envelope code on non-OK', async () => {
    fetchMock.mockImplementation(() => Promise.resolve(jsonResponse({ error: { code: 'conflict' } }, 409)));
    await expect(getConsentAgreement('a1')).rejects.toBeInstanceOf(ApiError);
    await expect(getConsentAgreement('a1')).rejects.toMatchObject({ status: 409, code: 'conflict' });
  });
});
