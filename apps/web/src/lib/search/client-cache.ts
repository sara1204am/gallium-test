// Lightweight client-side cache for command-palette search responses (Phase 1).
//
// Complements the server Redis cache (Phase 3): it stops re-typing or going
// back to an already-run query from re-firing the network. Bounded LRU with a
// short TTL; deliberately in-memory (no localStorage) so it dies with the tab
// and never persists scoped results.

interface Entry<T> {
  value: T;
  at: number;
}

export class ClientSearchCache<T> {
  private readonly map = new Map<string, Entry<T>>();

  constructor(
    private readonly max = 20,
    private readonly ttlMs = 30_000,
  ) {}

  get(key: string): T | undefined {
    const entry = this.map.get(key);
    if (!entry) return undefined;
    if (Date.now() - entry.at > this.ttlMs) {
      this.map.delete(key);
      return undefined;
    }
    // LRU bump: re-insert so it becomes the most-recently-used.
    this.map.delete(key);
    this.map.set(key, entry);
    return entry.value;
  }

  set(key: string, value: T): void {
    this.map.delete(key);
    this.map.set(key, { value, at: Date.now() });
    while (this.map.size > this.max) {
      const oldest = this.map.keys().next().value;
      if (oldest === undefined) break;
      this.map.delete(oldest);
    }
  }

  clear(): void {
    this.map.clear();
  }
}
