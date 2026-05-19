// `console.*` is banned in server code — every server module receives a
// pino logger via the request context. The bootstrap env loader is the only
// permitted exception (it runs before the logger is constructed).
import { walk, readUtf8, rel } from '../util.mjs';
import { join } from 'node:path';

const SERVER_ROOTS = ['apps/web/src/server', 'apps/worker/src'];
const CONSOLE_RE = /\bconsole\.(log|info|debug|warn|error)\s*\(/;
const ALLOW_RE = /(?:\/\/\s*EXCEPTION:|eslint-disable-(?:next-)?line\s+no-console)/;

// Bootstrap files run before pino is ready.
const ALLOW_PATHS = new Set([
  'apps/web/src/server/env.ts',
  'apps/worker/src/env.ts',
]);

export default {
  id: 'server-console',
  label: 'No console.* in server code',
  async run({ root }) {
    const issues = [];
    for (const dir of SERVER_ROOTS) {
      const base = join(root, dir);
      for await (const path of walk(base, (p) => /\.(ts|mts)$/.test(p) && !p.endsWith('.d.ts'))) {
        if (/\.test\.ts$/.test(path)) continue;
        const relPath = rel(root, path);
        if (ALLOW_PATHS.has(relPath)) continue;
        const text = await readUtf8(path);
        const lines = text.split('\n');
        for (let i = 0; i < lines.length; i++) {
          if (!CONSOLE_RE.test(lines[i])) continue;
          const window = lines.slice(Math.max(0, i - 2), i + 1).join('\n');
          if (ALLOW_RE.test(window)) continue;
          issues.push({
            severity: 'error',
            message: 'console.* in server code; use the logger from request context',
            path: relPath,
            line: i + 1,
          });
        }
      }
    }
    return { issues };
  },
};
