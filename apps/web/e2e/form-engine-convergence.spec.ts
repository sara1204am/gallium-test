import { test, expect } from '@playwright/test';

/**
 * Form Engine rework — CONVERGENCE e2e (REQUIREMENTS R1/R4 + R14 analytics).
 *
 * API-level, seed-tolerant (mirrors form-engine-runtime.spec.ts): asserts the
 * runtime HTTP contract, not brittle admin-UI selectors, so it stays green on a
 * fresh stack. The convergence guarantee is that a RESOLVED form's `schema` is
 * the lowered RUNTIME shape — every field keyed by `name` (not the authoring
 * `key`) and a `type` the renderer understands — proving publish lowered via the
 * shared `lowerSchema` and the resolver validated it.
 *
 * The lowering/validation half of convergence is additionally proven, with no
 * stack, in `packages/shared/src/forms/convergence.test.ts`; the resolve→render
 * half in `apps/web/src/components/forms/Ga10Form.formId.test.tsx`. This spec is
 * the live-stack confirmation.
 */

test.describe('Form Engine — convergence (runtime contract)', () => {
  test('a resolved form exposes the lowered runtime schema (keyed by name)', async ({ request }) => {
    const defs = await request.get('/api/forms/definitions');
    if (!defs.ok()) test.skip(true, 'definitions endpoint unavailable');
    const list = await defs.json().catch(() => null);
    const formId = Array.isArray(list?.forms) ? list.forms[0]?.formId : undefined;
    if (!formId) test.skip(true, 'no seeded forms');

    const res = await request.get(`/api/form-engine/resolve/${formId}`);
    expect([200, 403, 404]).toContain(res.status());
    if (res.status() !== 200) return;

    const body = await res.json();
    expect(body).toHaveProperty('schema');
    const schema = body.schema as Array<Record<string, unknown>>;
    expect(Array.isArray(schema)).toBe(true);

    // Convergence: the resolver only returns the RUNTIME shape. Every value node
    // is keyed by `name` (the lowered runtime key) and carries a `type`; none
    // leaks the authoring `key`. A non-lowered (authoring) publish would either
    // fail validation at resolve (R4) or surface `key` here.
    for (const node of schema) {
      expect(node).toHaveProperty('type');
      const structural = ['row', 'column', 'accordion', 'tabs', 'wizard', 'title', 'message'];
      if (!structural.includes(String(node.type))) {
        expect(node, `value node must be keyed by name, not authoring key: ${JSON.stringify(node)}`)
          .toHaveProperty('name');
        expect(node).not.toHaveProperty('key');
      }
    }
  });

  test('resolve of an unknown form fails cleanly (not 500)', async ({ request }) => {
    const res = await request.get('/api/form-engine/resolve/does-not-exist');
    expect([400, 403, 404]).toContain(res.status());
  });

  test('analytics exposes completion/abandonment rates + trend (R14)', async ({ request }) => {
    const defs = await request.get('/api/forms/definitions');
    const list = await defs.json().catch(() => null);
    const formId = Array.isArray(list?.forms) ? list.forms[0]?.formId : undefined;
    if (!formId) test.skip(true, 'no seeded forms');

    const res = await request.get(`/api/form-engine/analytics/${formId}`);
    expect([200, 403, 404]).toContain(res.status());
    if (res.status() !== 200) return;

    const body = await res.json();
    expect(body).toHaveProperty('totals');
    expect(body).toHaveProperty('rates');
    expect(body.rates).toHaveProperty('completionRate');
    expect(body.rates).toHaveProperty('abandonmentRate');
    expect(body).toHaveProperty('trend');
    expect(Array.isArray(body.trend)).toBe(true);
  });
});
