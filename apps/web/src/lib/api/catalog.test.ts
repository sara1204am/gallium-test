// @vitest-environment jsdom
/**
 * `catalog` — CRUD wrappers for /api/catalogs/*. Reads can route offline via
 * `selectBackend`, so we force online. Covers URL+verb+csrf, querystrings, the
 * AI helper unwrapping, and the error path.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/data/selector', () => ({ selectBackend: () => 'online' }));
vi.mock('@/lib/data/repo-helpers', () => ({ repoGetMany: vi.fn(), repoGetOne: vi.fn() }));

import {
  listCatalogs,
  getCatalog,
  createCatalog,
  updateCatalog,
  deleteCatalog,
  cloneCatalog,
  addDependency,
  removeDependency,
  listItems,
  createItem,
  updateItem,
  deleteItem,
  reorderCatalogTree,
  reorderItems,
  getCatalogOverlap,
  aiSuggestItems,
  aiSortItems,
  aiTranslateLabel,
} from './catalog';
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
  document.cookie = 'ga10_csrf=cat-csrf';
});
afterEach(() => vi.unstubAllGlobals());

describe('catalog CRUD', () => {
  it('listCatalogs / getCatalog GET the online endpoint', async () => {
    await listCatalogs();
    expect([lastUrl(), lastInit().method]).toEqual(['/api/catalogs', 'GET']);
    await getCatalog('c 1');
    expect(lastUrl()).toBe('/api/catalogs/c%201');
  });

  it('createCatalog POSTs with csrf', async () => {
    await createCatalog({ code: 'COUNTRY' });
    expect([lastUrl(), lastInit().method]).toEqual(['/api/catalogs', 'POST']);
    expect(headers()['x-csrf-token']).toBe('cat-csrf');
    expect(JSON.parse(lastInit().body as string)).toEqual({ code: 'COUNTRY' });
  });

  it('updateCatalog PUTs, deleteCatalog DELETEs, cloneCatalog POSTs /clone', async () => {
    await updateCatalog('c1', { name: 'N' });
    expect([lastUrl(), lastInit().method]).toEqual(['/api/catalogs/c1', 'PUT']);
    await deleteCatalog('c1');
    expect([lastUrl(), lastInit().method]).toEqual(['/api/catalogs/c1', 'DELETE']);
    await cloneCatalog('c1', 'NEW', 'New name');
    expect(lastUrl()).toBe('/api/catalogs/clone');
    expect(JSON.parse(lastInit().body as string)).toEqual({ catalogId: 'c1', newCode: 'NEW', newName: 'New name' });
  });
});

describe('dependencies + items', () => {
  it('addDependency POSTs, removeDependency DELETEs with query', async () => {
    await addDependency('c1', 'p1');
    expect([lastUrl(), lastInit().method]).toEqual(['/api/catalogs/c1/deps', 'POST']);
    await removeDependency('c1', 'p1');
    expect(lastUrl()).toBe('/api/catalogs/c1/deps?parentId=p1');
    expect(lastInit().method).toBe('DELETE');
  });

  it('listItems serializes the activeOnly + parentItemId query', async () => {
    await listItems('c1', { parentItemId: 'i0', activeOnly: true });
    const url = lastUrl();
    expect(url).toContain('/api/catalogs/c1/items?');
    expect(url).toContain('parentItemId=i0');
    expect(url).toContain('activeOnly=true');
  });

  it('item CRUD routes to /items paths', async () => {
    await createItem('c1', { code: 'X' });
    expect([lastUrl(), lastInit().method]).toEqual(['/api/catalogs/c1/items', 'POST']);
    await updateItem('c1', 'i1', { label: 'L' });
    expect([lastUrl(), lastInit().method]).toEqual(['/api/catalogs/c1/items/i1', 'PUT']);
    await deleteItem('c1', 'i1');
    expect([lastUrl(), lastInit().method]).toEqual(['/api/catalogs/c1/items/i1', 'DELETE']);
  });

  it('reorder helpers PATCH their endpoints', async () => {
    await reorderCatalogTree([{ id: 'c1', parentCatalogId: null, sortOrder: 1 }]);
    expect([lastUrl(), lastInit().method]).toEqual(['/api/catalogs/reorder-tree', 'PATCH']);
    await reorderItems('c1', [{ id: 'i1', sortOrder: 1 }]);
    expect([lastUrl(), lastInit().method]).toEqual(['/api/catalogs/reorder', 'PATCH']);
    expect(JSON.parse(lastInit().body as string)).toEqual({ catalogId: 'c1', items: [{ id: 'i1', sortOrder: 1 }] });
  });

  it('getCatalogOverlap GETs /overlap', async () => {
    await getCatalogOverlap('c1');
    expect([lastUrl(), lastInit().method]).toEqual(['/api/catalogs/c1/overlap', 'GET']);
  });
});

describe('AI helpers unwrap their envelope', () => {
  it('aiSuggestItems returns .items', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ items: [{ code: 'A', labels: {} }] }));
    const out = await aiSuggestItems({ catalogId: 'c1', count: 1, targetLocales: ['en'] });
    expect(out).toEqual([{ code: 'A', labels: {} }]);
    expect(lastUrl()).toBe('/api/ai/catalog-suggest-items');
  });

  it('aiSortItems returns .orderedIds', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ orderedIds: ['i2', 'i1'] }));
    await expect(aiSortItems({ catalogId: 'c1' })).resolves.toEqual(['i2', 'i1']);
    expect(lastUrl()).toBe('/api/ai/catalog-sort-items');
  });

  it('aiTranslateLabel returns .translations and adds field=label', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ translations: { es: 'Hola' } }));
    const out = await aiTranslateLabel({ text: 'Hi', sourceLang: 'en', targetLocales: ['es'] });
    expect(out).toEqual({ es: 'Hola' });
    expect(lastUrl()).toBe('/api/ai/catalog-translate');
    expect(JSON.parse(lastInit().body as string)).toMatchObject({ field: 'label', text: 'Hi' });
  });
});

describe('error path', () => {
  it('throws ApiError on non-OK', async () => {
    fetchMock.mockImplementation(() => Promise.resolve(jsonResponse({ error: { code: 'conflict' } }, 409)));
    await expect(getCatalog('c1')).rejects.toBeInstanceOf(ApiError);
    await expect(getCatalog('c1')).rejects.toMatchObject({ status: 409, code: 'conflict' });
  });
});
