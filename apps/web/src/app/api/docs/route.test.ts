import { describe, expect, it } from 'vitest';

// Public, static HTML — no auth, no service boundary. Assert the contract:
// 200 + text/html + a Swagger mount that points at /openapi.json.
describe('GET /api/docs', () => {
  it('serves the Swagger UI HTML', async () => {
    const { GET } = await import('./route');
    const res = GET();
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('text/html');
    const html = await res.text();
    expect(html).toContain('swagger-ui');
    expect(html).toContain('/openapi.json');
  });
});
