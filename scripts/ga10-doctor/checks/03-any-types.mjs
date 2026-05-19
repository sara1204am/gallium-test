// CLAUDE.md prohibits `any` types unless preceded by
// `// AI: any allowed because <reason>`. We accept both `// AI: ...` and
// the equivalent biome-ignore comments since the existing codebase uses both.
import { walk, readUtf8, rel } from '../util.mjs';
import { join } from 'node:path';

const ANY_RE = /(?<![\w$.])(?::\s*any\b|<any[>,\s]|\bas\s+any\b)/;
const ALLOW_COMMENT_RE = /(?:\/\/\s*AI:\s*any allowed because|biome-ignore.*noExplicitAny|eslint-disable.*no-explicit-any)/;

// Lines that are obviously inside a string or regex literal — skip to avoid
// flagging meta-checks (e.g. tools that themselves grep for `: any`).
function lineIsLiteralContext(line) {
  // Whole line is inside quotes/backticks, or a regex literal that contains "any".
  if (/^\s*['"`]/.test(line)) return true;
  if (/\/.*any.*\//.test(line) && /pattern:\s*\//.test(line)) return true;
  // Markdown / message strings that *describe* the rule.
  if (/message:\s*['"`].*any/i.test(line)) return true;
  return false;
}

const SCAN_DIRS = ['apps/web/src', 'apps/worker/src', 'packages'];

export default {
  id: 'any-types',
  label: 'No unannotated `any` types',
  async run({ root }) {
    const issues = [];
    for (const dir of SCAN_DIRS) {
      const base = join(root, dir);
      for await (const path of walk(base, (p) => /\.(ts|tsx|mts)$/.test(p) && !p.endsWith('.d.ts'))) {
        if (/\.test\.tsx?$/.test(path)) continue;
        const text = await readUtf8(path);
        const lines = text.split('\n');
        for (let i = 0; i < lines.length; i++) {
          if (!ANY_RE.test(lines[i])) continue;
          if (lineIsLiteralContext(lines[i])) continue;
          // Allow if a comment within 3 preceding lines authorizes it.
          const window = lines.slice(Math.max(0, i - 3), i + 1).join('\n');
          if (ALLOW_COMMENT_RE.test(window)) continue;
          issues.push({
            severity: 'error',
            message: `unannotated \`any\` — add \`// AI: any allowed because <reason>\` above or refine the type`,
            path: rel(root, path),
            line: i + 1,
          });
        }
      }
    }
    return { issues };
  },
};
