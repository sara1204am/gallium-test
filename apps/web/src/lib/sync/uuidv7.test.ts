// UUIDv7 layout test. We rely on string-sortability for stable op ordering
// at the server, so the property under test is: a UUID generated at time T2
// sorts after a UUID generated at time T1 (when T2 > T1, by at least 1ms).
import { describe, expect, it } from 'vitest';
import { uuidv7 } from './uuidv7';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

describe('uuidv7', () => {
  it('produces RFC 9562 v7 / variant-1 shaped strings', () => {
    for (let i = 0; i < 50; i++) {
      const id = uuidv7();
      expect(id).toMatch(UUID_RE);
    }
  });

  it('sorts lexicographically by generation time', async () => {
    const a = uuidv7();
    await new Promise((r) => setTimeout(r, 5));
    const b = uuidv7();
    await new Promise((r) => setTimeout(r, 5));
    const c = uuidv7();
    const sorted = [c, a, b].slice().sort();
    expect(sorted[0]).toBe(a);
    expect(sorted[1]).toBe(b);
    expect(sorted[2]).toBe(c);
  });
});
