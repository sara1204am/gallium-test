// Every variable parsed from `process.env` in the server boot path should be
// listed in the root .env.example so a fresh checkout boots without trial
// and error. The check parses the env schema and diffs key sets.
import { readUtf8, exists, rel } from '../util.mjs';
import { join } from 'node:path';

const ENV_SCHEMA = 'apps/web/src/server/env.ts';
const EXAMPLE = '.env.example';

// Optional vars that are intentionally not in the public example
// (e.g. provider creds that ship empty by default).
const OPTIONAL_ALLOW = new Set([
  // NEXT_PHASE is set by Next.js itself, not user-configured.
  'NEXT_PHASE',
]);

export default {
  id: 'env-example',
  label: 'env schema is mirrored in .env.example',
  async run({ root }) {
    const issues = [];
    const schemaPath = join(root, ENV_SCHEMA);
    const examplePath = join(root, EXAMPLE);

    if (!(await exists(schemaPath))) {
      issues.push({ severity: 'error', message: `schema not found: ${ENV_SCHEMA}` });
      return { issues };
    }

    const schemaText = await readUtf8(schemaPath);
    // Pull every UPPER_SNAKE_CASE identifier in z.object({ … }) keys.
    const schemaBlock = schemaText.match(/z\.object\s*\(\s*\{([\s\S]*?)\}\s*\)\s*;/);
    if (!schemaBlock) {
      issues.push({ severity: 'warn', message: 'could not locate z.object(...) in env schema' });
      return { issues };
    }
    const keys = [...schemaBlock[1].matchAll(/^\s*([A-Z][A-Z0-9_]+)\s*:/gm)].map((m) => m[1]);

    let exampleKeys = new Set();
    if (await exists(examplePath)) {
      const exampleText = await readUtf8(examplePath);
      exampleKeys = new Set(
        exampleText
          .split('\n')
          // Count both active (`KEY=`) and commented (`# KEY=`) lines: a
          // commented entry still documents an optional var for a fresh
          // checkout, which is the whole point of the mirror.
          .map((l) => l.match(/^\s*#?\s*([A-Z][A-Z0-9_]+)\s*=/))
          .filter((m) => m)
          .map((m) => m[1]),
      );
    } else {
      issues.push({ severity: 'error', message: `missing file: ${EXAMPLE}` });
    }

    for (const key of keys) {
      if (OPTIONAL_ALLOW.has(key)) continue;
      if (!exampleKeys.has(key)) {
        issues.push({
          severity: 'warn',
          message: `env var ${key} is in the schema but not in ${EXAMPLE}`,
          path: rel(root, examplePath),
        });
      }
    }
    return { issues };
  },
};
