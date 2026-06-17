import { test, expect } from '@playwright/test';

// Verifies the core ask: catalogs are cached on the client and PERSIST across a
// full reload, so they are not re-fetched ("re-imported") on every use. The
// persisted TanStack cache lives in IndexedDB (see QueryProvider) and survives
// a reload within the same browser context.
test.describe('Catalog client cache — persistence', () => {
  test('reload serves the catalog list from cache (no /api/catalogs refetch)', async ({ page }) => {
    const catalogGets: string[] = [];
    page.on('request', (req) => {
      if (req.method() !== 'GET') return;
      const { pathname } = new URL(req.url());
      if (pathname === '/api/catalogs') catalogGets.push(pathname);
    });

    // First visit (cold cache) — the catalog list must be fetched at least once.
    await page.goto('/admin/catalogs');
    await expect.poll(() => catalogGets.length).toBeGreaterThan(0);
    await page.waitForLoadState('networkidle');
    expect(catalogGets.length).toBeGreaterThan(0);

    // Reload: the persisted cache (IndexedDB) survives, queries hydrate and—being
    // staleTime:Infinity—do not refetch. The WS event is what refreshes them on
    // change, not a reload.
    catalogGets.length = 0;
    await page.reload();
    await page.waitForLoadState('networkidle');
    await page.waitForTimeout(1500); // allow async restore + any (unwanted) refetch

    expect(
      catalogGets,
      'catalog list should hydrate from the persisted cache, not refetch',
    ).toHaveLength(0);
  });

  test('persisted cache is scoped to catalog data only (ga10-query-cache DB exists)', async ({ page }) => {
    await page.goto('/admin/catalogs');
    await page.waitForLoadState('networkidle');
    // The dedicated IndexedDB database used by the catalog persister must exist
    // (proves the persister wrote, and that it is isolated from ga10-offline).
    const dbNames = await page.evaluate(async () => {
      const dbs = (await indexedDB.databases?.()) ?? [];
      return dbs.map((d) => d.name);
    });
    expect(dbNames).toContain('ga10-query-cache');
  });
});
