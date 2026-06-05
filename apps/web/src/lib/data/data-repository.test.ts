// dataRepository contract tests — online backend (DATA-001).
//
// Covers the DATA-001 acceptance criterion: with status='online', getMany goes
// to the API. Offline-backend and selector cases are added in DATA-002/003.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createDataRepository } from './index';

afterEach(() => {
  vi.restoreAllMocks();
});

describe('OnlineDataBackend (via repository)', () => {
  it('getMany online fetches from the API', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ rows: [{ id: 'b1', firstName: 'Ana' }], total: 1 }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }),
    );
    const { onlineBackend } = await import('./online-backend');
    const repo = createDataRepository({ online: onlineBackend, selectBackend: () => 'online' });

    const rows = await repo.getMany('beneficiary', { search: 'Ana' });

    expect(fetchSpy).toHaveBeenCalledOnce();
    const url = String(fetchSpy.mock.calls[0]?.[0]);
    expect(url).toContain('/api/beneficiaries');
    expect(url).toContain('search=Ana');
    expect(rows).toEqual([{ id: 'b1', firstName: 'Ana' }]);
  });

  it('upsert online with an id PUTs to the server', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ id: 'b1', firstName: 'Bob' }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }),
    );
    const { onlineBackend } = await import('./online-backend');
    const repo = createDataRepository({ online: onlineBackend, selectBackend: () => 'online' });

    await repo.upsert('beneficiary', { id: 'b1', firstName: 'Bob' });

    const [, init] = fetchSpy.mock.calls[0] ?? [];
    expect((init as RequestInit).method).toBe('PUT');
  });

  it('getOne online maps 404 to null', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ error: { code: 'not_found' } }), { status: 404 }),
    );
    const { onlineBackend } = await import('./online-backend');
    const repo = createDataRepository({ online: onlineBackend, selectBackend: () => 'online' });

    await expect(repo.getOne('beneficiary', 'missing')).resolves.toBeNull();
  });
});
