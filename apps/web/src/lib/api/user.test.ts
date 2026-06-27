// @vitest-environment jsdom
/**
 * `user` — self-service profile wrappers for /api/user/*. `authedCall` always
 * sends the csrf header (when the cookie exists). Tests cover verb+url+body,
 * the multipart photo upload, and the typed error path.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  getProfile,
  updateProfile,
  changePassword,
  setPreference,
  completeWelcome,
  acceptStaffConsent,
  uploadProfilePhoto,
  deleteProfilePhoto,
} from './user';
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
  document.cookie = 'ga10_csrf=usr-csrf';
});
afterEach(() => vi.unstubAllGlobals());

describe('profile', () => {
  it('getProfile GETs /profile', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ id: 'u1', email: 'a@b.c' }));
    const out = await getProfile();
    expect(out).toMatchObject({ id: 'u1' });
    expect([lastUrl(), lastInit().method]).toEqual(['/api/user/profile', 'GET']);
    expect(headers()['x-csrf-token']).toBe('usr-csrf');
  });

  it('updateProfile PATCHes /profile with body', async () => {
    await updateProfile({ firstName: 'Ada' });
    expect([lastUrl(), lastInit().method]).toEqual(['/api/user/profile', 'PATCH']);
    expect(JSON.parse(lastInit().body as string)).toEqual({ firstName: 'Ada' });
  });

  it('changePassword POSTs /auth/change-password', async () => {
    await changePassword({ currentPassword: 'a', newPassword: 'b' });
    expect([lastUrl(), lastInit().method]).toEqual(['/api/auth/change-password', 'POST']);
  });

  it('setPreference POSTs /preference with type+value', async () => {
    await setPreference('theme', 'dark');
    expect([lastUrl(), lastInit().method]).toEqual(['/api/user/preference', 'POST']);
    expect(JSON.parse(lastInit().body as string)).toEqual({ type: 'theme', value: 'dark' });
  });

  it('completeWelcome / acceptStaffConsent POST their gates', async () => {
    await completeWelcome();
    expect([lastUrl(), lastInit().method]).toEqual(['/api/user/welcome/complete', 'POST']);
    await acceptStaffConsent();
    expect([lastUrl(), lastInit().method]).toEqual(['/api/user/consent/accept', 'POST']);
  });
});

describe('profile photo', () => {
  it('uploadProfilePhoto POSTs FormData with csrf, no json content-type', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ profileImage: 'url1' }));
    const file = new File(['x'], 'a.png', { type: 'image/png' });
    const out = await uploadProfilePhoto(file);
    expect(out).toEqual({ profileImage: 'url1' });
    expect([lastUrl(), lastInit().method]).toEqual(['/api/user/profile/photo', 'POST']);
    expect(headers()['x-csrf-token']).toBe('usr-csrf');
    expect(headers()['content-type']).toBeUndefined();
    expect(lastInit().body).toBeInstanceOf(FormData);
    expect((lastInit().body as FormData).get('file')).toBeInstanceOf(File);
  });

  it('uploadProfilePhoto throws ApiError(upload_failed) on non-OK', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ error: { code: 'too_big' } }, 413));
    const file = new File(['x'], 'a.png', { type: 'image/png' });
    await expect(uploadProfilePhoto(file)).rejects.toMatchObject({ status: 413, code: 'too_big' });
  });

  it('deleteProfilePhoto DELETEs /profile/photo', async () => {
    await deleteProfilePhoto();
    expect([lastUrl(), lastInit().method]).toEqual(['/api/user/profile/photo', 'DELETE']);
  });
});

describe('error path', () => {
  it('throws ApiError on a non-OK authedCall', async () => {
    fetchMock.mockImplementation(() => Promise.resolve(jsonResponse({ error: { code: 'unauthorized' } }, 401)));
    await expect(getProfile()).rejects.toBeInstanceOf(ApiError);
    await expect(getProfile()).rejects.toMatchObject({ status: 401, code: 'unauthorized' });
  });
});
