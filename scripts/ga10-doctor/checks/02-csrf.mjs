// Every mutating HTTP handler exported from an admin route must call
// `verifyCsrf(req)`. We grep for the handler signature + assert verifyCsrf
// appears in the same file.
import { walk, readUtf8, rel } from '../util.mjs';
import { join } from 'node:path';

const MUTATION_VERBS = ['POST', 'PUT', 'PATCH', 'DELETE'];

export default {
  id: 'csrf',
  label: 'Mutating admin handlers call verifyCsrf',
  async run({ root }) {
    const issues = [];
    const adminDir = join(root, 'apps/web/src/app/api/admin');
    for await (const path of walk(adminDir, (p) => p.endsWith('/route.ts'))) {
      const text = await readUtf8(path);
      const verbs = MUTATION_VERBS.filter((v) => new RegExp(`export\\s+async\\s+function\\s+${v}\\b`).test(text));
      if (verbs.length === 0) continue;
      if (!/\bverifyCsrf\s*\(/.test(text)) {
        issues.push({
          severity: 'error',
          message: `mutating handler(s) ${verbs.join('/')} but no verifyCsrf() call`,
          path: rel(root, path),
        });
      }
    }
    return { issues };
  },
};
