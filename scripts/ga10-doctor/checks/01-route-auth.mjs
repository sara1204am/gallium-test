// Every route under apps/web/src/app/api/admin/ must use `requireAuth` or
// `withAuth`. Public endpoints (e.g. /api/forms/public/[token]) are
// intentionally exempt; everything under /admin/ is staff-only.
import { walk, readUtf8, rel } from '../util.mjs';
import { join } from 'node:path';

const AUTH_PATTERNS = [/\brequireAuth\b/, /\bwithAuth\b/];

export default {
  id: 'route-auth',
  label: 'Admin route handlers enforce auth',
  async run({ root }) {
    const issues = [];
    const adminDir = join(root, 'apps/web/src/app/api/admin');
    for await (const path of walk(adminDir, (p) => p.endsWith('/route.ts'))) {
      const text = await readUtf8(path);
      if (!AUTH_PATTERNS.some((re) => re.test(text))) {
        issues.push({
          severity: 'error',
          message: 'admin route missing requireAuth/withAuth',
          path: rel(root, path),
        });
      }
    }
    return { issues };
  },
};
