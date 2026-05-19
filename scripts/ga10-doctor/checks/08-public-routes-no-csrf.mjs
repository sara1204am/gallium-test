// Sanity check the inverse of the CSRF rule: routes under /api/forms/public/
// MUST NOT call verifyCsrf (anonymous clients can't satisfy double-submit).
// They MUST instead validate a token via the service layer.
import { walk, readUtf8, rel } from '../util.mjs';
import { join } from 'node:path';

const PUBLIC_DIR = 'apps/web/src/app/api/forms/public';

export default {
  id: 'public-routes-no-csrf',
  label: 'Public token routes intentionally skip CSRF',
  async run({ root }) {
    const issues = [];
    const dir = join(root, PUBLIC_DIR);
    for await (const path of walk(dir, (p) => p.endsWith('/route.ts'))) {
      const text = await readUtf8(path);
      if (/\bverifyCsrf\s*\(/.test(text)) {
        issues.push({
          severity: 'error',
          message: 'public token route calls verifyCsrf — anonymous clients have no cookie to defend',
          path: rel(root, path),
        });
      }
      // Belt-and-suspenders: such routes must validate a token via the service.
      if (!/\btoken\b/.test(text)) {
        issues.push({
          severity: 'warn',
          message: 'public route does not reference a token — every public surface should be token-gated',
          path: rel(root, path),
        });
      }
    }
    return { issues };
  },
};
