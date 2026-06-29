import { describe, expect, it, vi } from 'vitest';

// Auth-gated by middleware; from here it's static HTML. Assert the contract:
// 200 + text/html + a Swagger mount that points at /openapi.json, AND that the
// per-request CSP nonce (from `x-nonce`) is stamped on every <script> so the
// prod CSP (`script-src 'self' 'nonce-...' 'strict-dynamic'`) doesn't block it.
vi.mock('next/headers', () => ({
  headers: () => Promise.resolve(new Headers({ 'x-nonce': 'test-nonce' })),
}));

describe('GET /api/docs', () => {
  it('serves the Swagger UI HTML with the nonce on every script', async () => {
    const { GET } = await import('./route');
    const res = await GET();
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('text/html');
    const html = await res.text();
    expect(html).toContain('swagger-ui');
    expect(html).toContain('/openapi.json');

    // No <script> may be emitted without the nonce — otherwise the prod CSP
    // blocks it and the docs page is broken.
    const scripts = html.match(/<script\b[^>]*>/g) ?? [];
    expect(scripts.length).toBeGreaterThan(0);
    for (const tag of scripts) {
      expect(tag).toContain('nonce="test-nonce"');
    }
  });
});
