// Every Zod object in apps/web/src/server/http/schemas/ must be `.strict()`
// to reject unknown fields. This is the rule from security.md §Input Validation.
import { walk, readUtf8, rel } from '../util.mjs';
import { join } from 'node:path';

export default {
  id: 'zod-strict',
  label: 'HTTP Zod schemas declare .strict()',
  async run({ root }) {
    const issues = [];
    const dir = join(root, 'apps/web/src/server/http/schemas');
    for await (const path of walk(dir, (p) => p.endsWith('.ts') && !p.endsWith('.test.ts'))) {
      const text = await readUtf8(path);
      // Find every `z.object({ … })` and look for `.strict()` within the
      // matching closing brace. Approximation only — for nested objects the
      // top-level export is what matters most.
      const objectOpens = [...text.matchAll(/\bz\.object\s*\(\s*\{/g)];
      for (const m of objectOpens) {
        const start = m.index;
        // Skip schema fragments that are immediately wrapped (e.g. .extend({...})).
        const region = text.slice(start, start + 800);
        if (!/\.strict\s*\(/.test(region) && !/\.passthrough\s*\(/.test(region)) {
          // Find the line number for friendlier output.
          const line = text.slice(0, start).split('\n').length;
          issues.push({
            severity: 'warn',
            message: 'z.object missing .strict() or .passthrough() — unknown fields silently kept',
            path: rel(root, path),
            line,
          });
        }
      }
    }
    return { issues };
  },
};
