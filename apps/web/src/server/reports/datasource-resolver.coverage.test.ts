import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { Datasource } from '@ga10/shared';

// `applyTransforms` + SSRF host blocking are already covered by
// datasource-resolver.test.ts / ssrf.test.ts. This file covers the rest:
// resolveDatasource (cache + transformer wiring) and resolveRawDatasource's
// per-type branches (internal/prisma-query/static/rest-api/graphql/default),
// URL interpolation, and safeFetch redirect re-validation.

const queryFn = vi.fn();
vi.mock('./queries/index', () => ({
  whitelistedQueries: { 'bene-list': (...a: unknown[]) => queryFn(...a) },
}));

const executePrismaQuery = vi.fn();
vi.mock('./prisma-query', () => ({ executePrismaQuery: (...a: unknown[]) => executePrismaQuery(...a) }));

const readDatasourceCache = vi.fn();
const writeDatasourceCache = vi.fn();
vi.mock('./datasource-cache', () => ({
  datasourceCacheKey: () => 'ck',
  readDatasourceCache: (...a: unknown[]) => readDatasourceCache(...a),
  writeDatasourceCache: (...a: unknown[]) => writeDatasourceCache(...a),
}));

import { resolveDatasource, validateDatasourceUrl } from './datasource-resolver';

const ds = (over: Partial<Datasource>): Datasource => ({ id: 'd1', type: 'static', ...over }) as Datasource;

beforeEach(() => {
  queryFn.mockReset();
  executePrismaQuery.mockReset();
  readDatasourceCache.mockReset().mockResolvedValue(null);
  writeDatasourceCache.mockReset().mockResolvedValue(undefined);
  vi.unstubAllGlobals();
});

describe('validateDatasourceUrl — error codes', () => {
  it('throws datasource_url_invalid on an unparseable URL', () => {
    expect(() => validateDatasourceUrl('not a url')).toThrow('datasource_url_invalid');
  });
  it('throws datasource_url_protocol on a non-http(s) scheme', () => {
    expect(() => validateDatasourceUrl('ftp://example.com')).toThrow('datasource_url_protocol');
  });
  it('throws datasource_url_private_network on a blocked host', () => {
    expect(() => validateDatasourceUrl('http://127.0.0.1')).toThrow('datasource_url_private_network');
  });
});

describe('resolveDatasource — cache', () => {
  it('returns cached rows without resolving when present', async () => {
    readDatasourceCache.mockResolvedValue([{ cached: true }]);
    const out = await resolveDatasource(ds({ type: 'static', data: [{ fresh: true }] }), {}, 'u1');
    expect(out).toEqual([{ cached: true }]);
    expect(writeDatasourceCache).not.toHaveBeenCalled();
  });

  it('writes the resolved rows to cache on a miss', async () => {
    const out = await resolveDatasource(ds({ type: 'static', data: [{ a: 1 }] }), {}, 'u1');
    expect(out).toEqual([{ a: 1 }]);
    expect(writeDatasourceCache).toHaveBeenCalledWith('ck', [{ a: 1 }]);
  });

  it('skips the cache entirely when opts.cache === false (live preview)', async () => {
    const out = await resolveDatasource(ds({ type: 'static', data: [{ a: 1 }] }), {}, 'u1', {}, { cache: false });
    expect(out).toEqual([{ a: 1 }]);
    expect(readDatasourceCache).not.toHaveBeenCalled();
    expect(writeDatasourceCache).not.toHaveBeenCalled();
  });

  it('applies the post-fetch transformer to object rows', async () => {
    const out = await resolveDatasource(
      ds({ type: 'static', data: [{ n: 3 }, { n: 1 }, { n: 2 }], transformer: [{ type: 'sort', expression: 'n' }] }),
      {}, 'u1',
    );
    expect((out as { n: number }[]).map((r) => r.n)).toEqual([1, 2, 3]);
  });
});

describe('resolveRawDatasource — branches', () => {
  it('static: wraps a non-array value, empties null', async () => {
    expect(await resolveDatasource(ds({ type: 'static', data: { one: 1 } }), {}, 'u', {}, { cache: false })).toEqual([{ one: 1 }]);
    expect(await resolveDatasource(ds({ type: 'static', data: null }), {}, 'u', {}, { cache: false })).toEqual([]);
  });

  it('internal: calls the whitelisted query with enriched params + userId', async () => {
    queryFn.mockResolvedValue([{ id: 'b1' }]);
    const out = await resolveDatasource(ds({ type: 'internal', queryKey: 'bene-list' }), { foo: 'bar' }, 'u9', {}, { cache: false });
    expect(out).toEqual([{ id: 'b1' }]);
    const [enriched, userId] = queryFn.mock.calls[0]!;
    expect(userId).toBe('u9');
    expect(enriched).toMatchObject({ foo: 'bar', reportId: '' }); // system vars injected
  });

  it('internal: throws when queryKey missing', async () => {
    await expect(resolveDatasource(ds({ type: 'internal' }), {}, 'u', {}, { cache: false })).rejects.toThrow('missing_query_key');
  });

  it('internal: throws when query not whitelisted', async () => {
    await expect(resolveDatasource(ds({ type: 'internal', queryKey: 'evil' }), {}, 'u', {}, { cache: false }))
      .rejects.toThrow('query_not_whitelisted:evil');
  });

  it('prisma-query: delegates to executePrismaQuery', async () => {
    executePrismaQuery.mockResolvedValue([{ id: 1 }]);
    const out = await resolveDatasource(ds({ type: 'prisma-query', model: 'beneficiary', take: 5 }), {}, 'u', {}, { cache: false });
    expect(out).toEqual([{ id: 1 }]);
    expect(executePrismaQuery).toHaveBeenCalledWith(
      expect.objectContaining({ model: 'beneficiary', take: 5 }),
      expect.any(Object),
      { userId: 'u' },
    );
  });

  it('rest-api: throws when url missing', async () => {
    await expect(resolveDatasource(ds({ type: 'rest-api' }), {}, 'u', {}, { cache: false })).rejects.toThrow('missing_datasource_url');
  });

  it('rest-api: interpolates {{tokens}} into the URL and wraps a single object', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => ({ id: 'x' }), headers: new Headers() });
    vi.stubGlobal('fetch', fetchMock);
    const out = await resolveDatasource(
      ds({ type: 'rest-api', url: 'https://api.example.com/u/{{uid}}' }),
      { uid: '42' }, 'u', {}, { cache: false },
    );
    expect(out).toEqual([{ id: 'x' }]);
    expect(fetchMock.mock.calls[0]![0]).toBe('https://api.example.com/u/42');
  });

  it('rest-api: throws on a non-ok response', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 503, headers: new Headers() }));
    await expect(resolveDatasource(ds({ type: 'rest-api', url: 'https://api.example.com/x' }), {}, 'u', {}, { cache: false }))
      .rejects.toThrow(/REST request failed: 503/);
  });

  it('rest-api: re-validates a redirect target and blocks an SSRF redirect', async () => {
    // Public URL 302s to loopback → safeFetch must reject before following.
    const fetchMock = vi.fn().mockResolvedValue({
      ok: false, status: 302,
      headers: new Headers({ location: 'http://127.0.0.1/secret' }),
    });
    vi.stubGlobal('fetch', fetchMock);
    await expect(resolveDatasource(ds({ type: 'rest-api', url: 'https://api.example.com/x' }), {}, 'u', {}, { cache: false }))
      .rejects.toThrow('datasource_url_private_network');
  });

  it('graphql: posts query+variables and unwraps the first data key', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true, status: 200, headers: new Headers(),
      json: async () => ({ data: { users: [{ id: 1 }, { id: 2 }] } }),
    });
    vi.stubGlobal('fetch', fetchMock);
    const out = await resolveDatasource(
      ds({ type: 'graphql', url: 'https://gql.example.com', graphqlQuery: 'query { users { id } }' }),
      { region: 'eu' }, 'u', {}, { cache: false },
    );
    expect(out).toEqual([{ id: 1 }, { id: 2 }]);
    const body = JSON.parse(fetchMock.mock.calls[0]![1].body);
    expect(body.variables).toMatchObject({ region: 'eu' });
    expect(body.variables.currentDate).toBeUndefined(); // system keys stripped
  });

  it('graphql: throws when graphqlQuery missing', async () => {
    await expect(resolveDatasource(ds({ type: 'graphql', url: 'https://gql.example.com' }), {}, 'u', {}, { cache: false }))
      .rejects.toThrow('missing_graphql_query');
  });

  it('graphql: throws when the response carries errors', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: true, status: 200, headers: new Headers(),
      json: async () => ({ errors: [{ message: 'boom' }] }),
    }));
    await expect(resolveDatasource(
      ds({ type: 'graphql', url: 'https://gql.example.com', graphqlQuery: 'query{x}' }), {}, 'u', {}, { cache: false },
    )).rejects.toThrow(/GraphQL errors/);
  });
});
