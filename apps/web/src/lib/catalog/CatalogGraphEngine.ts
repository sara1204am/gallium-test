/**
 * CatalogGraphEngine — client-side N-level DAG resolver for catalogs.
 *
 * Terminology:
 *   catalog   — a named lookup list (e.g. "country", "city", "grade")
 *   dep edge  — catalog B "dependsOn" catalog A means B's items are filtered
 *               by a selected item from A (e.g. city items filtered by country)
 *   DAG       — directed acyclic graph; parents load before children
 */

export interface CatalogMeta {
  id: string;
  code: string;
  name: string | null;
  dependsOn: Array<{ parent: { id: string; code: string; name: string | null } }>;
}

export interface CatalogItem {
  id: string;
  catalogId: string;
  code: string;
  label: string | null;
  parentItemId: string | null;
  sortOrder: number | null;
  active: boolean;
}

export interface CatalogWithItems extends CatalogMeta {
  items: CatalogItem[];
}

export interface CatalogGraph {
  nodes: string[];
  edges: Array<[string, string]>;
  order: string[];
}

// ─── Resolver interface (Strategy pattern) ───────────────────────────────────

export interface CatalogResolver {
  fetchMeta(codes: string[]): Promise<CatalogMeta[]>;
  fetchItems(catalogId: string, opts: { parentItemId?: string | null; activeOnly: boolean }): Promise<CatalogItem[]>;
}

// ─── Online resolver — calls /api/catalogs ────────────────────────────────────

export class OnlineResolver implements CatalogResolver {
  async fetchMeta(codes: string[]): Promise<CatalogMeta[]> {
    const res = await fetch('/api/catalogs', { credentials: 'include' });
    if (!res.ok) throw new Error(`catalog meta fetch failed: ${res.status}`);
    const all = (await res.json()) as CatalogMeta[];
    if (codes.length === 0) return all;
    const set = new Set(codes);
    return all.filter((c) => set.has(c.code));
  }

  async fetchItems(
    catalogId: string,
    opts: { parentItemId?: string | null; activeOnly: boolean },
  ): Promise<CatalogItem[]> {
    const params = new URLSearchParams({ activeOnly: String(opts.activeOnly) });
    if (opts.parentItemId) params.set('parentItemId', opts.parentItemId);
    const res = await fetch(`/api/catalogs/${encodeURIComponent(catalogId)}/items?${params}`, {
      credentials: 'include',
    });
    if (!res.ok) throw new Error(`catalog items fetch failed: ${res.status}`);
    return res.json() as Promise<CatalogItem[]>;
  }
}

// ─── HybridResolver — online with stale-while-revalidate ─────────────────────

export class HybridResolver implements CatalogResolver {
  private inner: OnlineResolver;
  private metaCache = new Map<string, CatalogMeta>();
  private itemCache = new Map<string, CatalogItem[]>();

  constructor() {
    this.inner = new OnlineResolver();
  }

  async fetchMeta(codes: string[]): Promise<CatalogMeta[]> {
    const results: CatalogMeta[] = [];
    const missing: string[] = [];
    for (const code of codes) {
      const hit = this.metaCache.get(code);
      if (hit) results.push(hit);
      else missing.push(code);
    }
    if (missing.length > 0) {
      const fetched = await this.inner.fetchMeta(missing);
      for (const m of fetched) {
        this.metaCache.set(m.code, m);
        results.push(m);
      }
    }
    return results;
  }

  async fetchItems(
    catalogId: string,
    opts: { parentItemId?: string | null; activeOnly: boolean },
  ): Promise<CatalogItem[]> {
    const key = `${catalogId}|${opts.parentItemId ?? ''}|${opts.activeOnly}`;
    const hit = this.itemCache.get(key);
    if (hit) return hit;
    const items = await this.inner.fetchItems(catalogId, opts);
    this.itemCache.set(key, items);
    return items;
  }

  invalidate(catalogId: string): void {
    for (const key of this.itemCache.keys()) {
      if (key.startsWith(`${catalogId}|`)) this.itemCache.delete(key);
    }
  }

  invalidateMeta(code: string): void {
    this.metaCache.delete(code);
  }

  clear(): void {
    this.metaCache.clear();
    this.itemCache.clear();
  }
}

// ─── CatalogGraphEngine ───────────────────────────────────────────────────────

export class CatalogGraphEngine {
  private resolver: HybridResolver;
  private subscribers = new Map<string, Set<() => void>>();
  private resolved = new Map<string, CatalogWithItems>();

  constructor(resolver?: CatalogResolver) {
    this.resolver = resolver instanceof HybridResolver
      ? resolver
      : new HybridResolver();
  }

  /**
   * Build a DAG from a list of catalog codes.
   * Returns the nodes (codes), edges ([child, parent]), and topological load order.
   */
  buildGraph(codes: string[]): CatalogGraph {
    const allMeta = [...this.resolved.values()];
    const nodeSet = new Set(codes);

    const edges: Array<[string, string]> = [];
    for (const meta of allMeta) {
      if (!nodeSet.has(meta.code)) continue;
      for (const dep of meta.dependsOn) {
        edges.push([meta.code, dep.parent.code]);
        nodeSet.add(dep.parent.code);
      }
    }

    const nodes = [...nodeSet];
    const order = this.topoSort(nodes, edges);
    return { nodes, edges, order };
  }

  private topoSort(nodes: string[], edges: Array<[string, string]>): string[] {
    const inDegree = new Map<string, number>(nodes.map((n) => [n, 0]));
    const adj = new Map<string, string[]>(nodes.map((n) => [n, []]));

    for (const [child, parent] of edges) {
      inDegree.set(child, (inDegree.get(child) ?? 0) + 1);
      adj.get(parent)?.push(child);
    }

    const queue = nodes.filter((n) => (inDegree.get(n) ?? 0) === 0);
    const result: string[] = [];

    while (queue.length > 0) {
      // biome-ignore lint/style/noNonNullAssertion: queue.length > 0 checked in while condition
      const node = queue.shift()!;
      result.push(node);
      for (const dep of adj.get(node) ?? []) {
        const newDeg = (inDegree.get(dep) ?? 1) - 1;
        inDegree.set(dep, newDeg);
        if (newDeg === 0) queue.push(dep);
      }
    }

    // Any remaining nodes (cycle or unknown) appended at end
    for (const n of nodes) {
      if (!result.includes(n)) result.push(n);
    }

    return result;
  }

  /**
   * Load all catalogs in topological order (parents before children).
   * Caches results; call invalidate() to force reload.
   */
  async resolveForSchema(codes: string[]): Promise<Map<string, CatalogWithItems>> {
    const metaList = await this.resolver.fetchMeta(codes);

    // Expand to include transitive dependencies
    const allCodes = new Set(codes);
    for (const m of metaList) {
      for (const dep of m.dependsOn) allCodes.add(dep.parent.code);
    }

    const allMeta = await this.resolver.fetchMeta([...allCodes]);
    const metaByCode = new Map(allMeta.map((m) => [m.code, m]));

    const graph = this.buildGraph([...allCodes]);

    // Load in topological order (parents first)
    for (const code of graph.order) {
      if (this.resolved.has(code)) continue;
      const meta = metaByCode.get(code);
      if (!meta) continue;
      const items = await this.resolver.fetchItems(meta.id, { activeOnly: true });
      this.resolved.set(code, { ...meta, items });
    }

    const result = new Map<string, CatalogWithItems>();
    for (const code of codes) {
      const entry = this.resolved.get(code);
      if (entry) result.set(code, entry);
    }
    return result;
  }

  /**
   * Get items for a catalog, filtered by a selected parent item.
   * If parentItemId is null/undefined, returns all active items.
   */
  filterByParent(catalogCode: string, parentItemId: string | null | undefined): CatalogItem[] {
    const entry = this.resolved.get(catalogCode);
    if (!entry) return [];
    if (!parentItemId) return entry.items;
    return entry.items.filter((item) => item.parentItemId === parentItemId);
  }

  /**
   * Subscribe to changes for one or more catalog codes.
   * Returns an unsubscribe function.
   */
  watch(codes: string[], onChange: () => void): () => void {
    for (const code of codes) {
      if (!this.subscribers.has(code)) this.subscribers.set(code, new Set());
      this.subscribers.get(code)?.add(onChange);
    }
    return () => {
      for (const code of codes) {
        this.subscribers.get(code)?.delete(onChange);
      }
    };
  }

  /**
   * Invalidate cached data for a catalog and notify watchers.
   * Call after mutating catalog items to keep UI in sync.
   */
  invalidate(code: string): void {
    const meta = this.resolved.get(code);
    if (meta) {
      this.resolver.invalidate(meta.id);
      this.resolver.invalidateMeta(code);
    }
    this.resolved.delete(code);
    for (const fn of this.subscribers.get(code) ?? []) fn();
  }

  /**
   * Clear the entire cache and notify all watchers.
   */
  reset(): void {
    this.resolver.clear();
    this.resolved.clear();
    for (const fns of this.subscribers.values()) {
      for (const fn of fns) fn();
    }
  }
}

// ─── Singleton for use in React components ────────────────────────────────────

let _engine: CatalogGraphEngine | null = null;

export function getCatalogEngine(): CatalogGraphEngine {
  if (!_engine) _engine = new CatalogGraphEngine();
  return _engine;
}
