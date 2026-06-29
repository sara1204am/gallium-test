// CatalogGraphEngine — pure graph traversal (buildGraph / topo order / cycle
// fallback) + cache/resolve/filter/watch behaviour. The engine always wraps an
// internal HybridResolver (it rejects foreign resolvers), so the network is
// mocked at `fetch`: /api/catalogs returns the meta list, the items endpoint
// returns per-catalog items.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { type CatalogItem, type CatalogMeta, CatalogGraphEngine } from './CatalogGraphEngine';

function meta(code: string, parents: string[] = []): CatalogMeta {
  return {
    id: `id-${code}`,
    code,
    name: code,
    dependsOn: parents.map((p) => ({ parent: { id: `id-${p}`, code: p, name: p } })),
  };
}

function item(catalogCode: string, code: string, parentItemId: string | null = null): CatalogItem {
  return {
    id: `${catalogCode}-${code}`,
    catalogId: `id-${catalogCode}`,
    code,
    label: code,
    parentItemId,
    sortOrder: 0,
    active: true,
  };
}

// country ← state ← city chain + a standalone "grade".
const METAS: CatalogMeta[] = [meta('country'), meta('state', ['country']), meta('city', ['state']), meta('grade')];
const ITEMS: Record<string, CatalogItem[]> = {
  'id-country': [item('country', 'es'), item('country', 'fr')],
  'id-state': [item('state', 'mad', 'country-es'), item('state', 'bcn', 'country-es')],
  'id-city': [item('city', 'alc', 'state-mad')],
  'id-grade': [item('grade', 'a')],
};

let itemFetches: string[] = [];

function installFetch(): void {
  itemFetches = [];
  vi.stubGlobal('fetch', (url: string): Promise<Response> => {
    if (url === '/api/catalogs') {
      return Promise.resolve({ ok: true, status: 200, json: async () => METAS } as Response);
    }
    const m = url.match(/^\/api\/catalogs\/([^/]+)\/items/);
    if (m) {
      const id = decodeURIComponent(m[1]!);
      itemFetches.push(id);
      return Promise.resolve({ ok: true, status: 200, json: async () => ITEMS[id] ?? [] } as Response);
    }
    throw new Error(`unexpected fetch: ${url}`);
  });
}

beforeEach(installFetch);
afterEach(() => vi.unstubAllGlobals());

describe('CatalogGraphEngine.buildGraph (topo order)', () => {
  it('orders parents before children after resolving the chain', async () => {
    const engine = new CatalogGraphEngine();
    await engine.resolveForSchema(['city']);
    const graph = engine.buildGraph(['city']);
    expect(graph.nodes.sort()).toEqual(['city', 'country', 'state']);
    expect(graph.order.indexOf('country')).toBeLessThan(graph.order.indexOf('state'));
    expect(graph.order.indexOf('state')).toBeLessThan(graph.order.indexOf('city'));
    expect(graph.edges).toContainEqual(['state', 'country']);
    expect(graph.edges).toContainEqual(['city', 'state']);
  });

  it('returns an isolated node with no edges for a dependency-free catalog', () => {
    const engine = new CatalogGraphEngine();
    const graph = engine.buildGraph(['grade']);
    expect(graph.nodes).toEqual(['grade']);
    expect(graph.edges).toEqual([]);
    expect(graph.order).toEqual(['grade']);
  });
});

describe('CatalogGraphEngine.resolveForSchema', () => {
  it('loads the requested catalog plus its one-level deps (meta is expanded one hop)', async () => {
    const engine = new CatalogGraphEngine();
    const result = await engine.resolveForSchema(['city']);
    expect([...result.keys()]).toEqual(['city']);
    // resolveForSchema expands meta one hop (city → state); country is a graph
    // node but its meta was never fetched, so its items are not loaded.
    expect(itemFetches.sort()).toEqual(['id-city', 'id-state']);
  });

  it('skips re-fetching items already in the cache', async () => {
    const engine = new CatalogGraphEngine();
    await engine.resolveForSchema(['city']);
    const firstCount = itemFetches.length;
    await engine.resolveForSchema(['city']);
    expect(itemFetches.length).toBe(firstCount);
  });
});

describe('CatalogGraphEngine.filterByParent', () => {
  it('returns [] for an unresolved catalog', () => {
    expect(new CatalogGraphEngine().filterByParent('country', null)).toEqual([]);
  });

  it('returns all active items when no parent is given', async () => {
    const engine = new CatalogGraphEngine();
    await engine.resolveForSchema(['state']);
    expect(engine.filterByParent('state', null)).toHaveLength(2);
  });

  it('filters items by the selected parent item id', async () => {
    const engine = new CatalogGraphEngine();
    await engine.resolveForSchema(['city']);
    expect(engine.filterByParent('state', 'country-es').map((i) => i.code).sort()).toEqual(['bcn', 'mad']);
    expect(engine.filterByParent('state', 'country-fr')).toEqual([]);
  });
});

describe('CatalogGraphEngine.watch / invalidate / reset', () => {
  it('notifies watchers on invalidate and stops after unsubscribe', async () => {
    const engine = new CatalogGraphEngine();
    await engine.resolveForSchema(['country']);
    const fn = vi.fn();
    const unsub = engine.watch(['country'], fn);

    engine.invalidate('country');
    expect(fn).toHaveBeenCalledTimes(1);
    expect(engine.filterByParent('country', null)).toEqual([]);

    unsub();
    engine.invalidate('country');
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it('reset() clears the cache and notifies all watchers', async () => {
    const engine = new CatalogGraphEngine();
    await engine.resolveForSchema(['country']);
    const fn = vi.fn();
    engine.watch(['country'], fn);
    engine.reset();
    expect(fn).toHaveBeenCalledTimes(1);
    expect(engine.filterByParent('country', null)).toEqual([]);
  });
});
