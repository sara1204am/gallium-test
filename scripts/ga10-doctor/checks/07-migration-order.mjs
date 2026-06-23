// Prisma migrations live in `apps/web/prisma/migrations/<ts>_<slug>/`.
// The directory name's timestamp prefix must:
//   - be 14 ASCII digits (YYYYMMDDHHmmss),
//   - sort lexicographically the same way it sorts chronologically (a free
//     property given the format, but we still verify nothing snuck in with a
//     different length),
//   - contain a migration.sql file.
import { readdir, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { rel } from '../util.mjs';

const MIGRATIONS_DIR = 'apps/web/prisma/migrations';

// Intentional non-schema folders that live under migrations/ but are NOT
// timestamped Prisma migrations (e.g. one-shot TS backfills with an empty
// migration.sql kept here to avoid Prisma P3015). They are exempt from the
// timestamp-prefix rule. See migrations/backfill/migration.sql for the rationale.
const NON_MIGRATION_FOLDERS = new Set(['backfill']);

export default {
  id: 'migration-order',
  label: 'Prisma migrations are well-formed',
  async run({ root }) {
    const issues = [];
    const dir = join(root, MIGRATIONS_DIR);
    let entries;
    try {
      entries = await readdir(dir, { withFileTypes: true });
    } catch {
      issues.push({ severity: 'error', message: `migrations dir not found: ${MIGRATIONS_DIR}` });
      return { issues };
    }
    const folders = entries.filter((e) => e.isDirectory()).map((e) => e.name);
    folders.sort();
    const seen = new Set();
    let prev = '';
    for (const name of folders) {
      if (NON_MIGRATION_FOLDERS.has(name)) continue;
      const match = name.match(/^(\d+)_/);
      if (!match) {
        issues.push({
          severity: 'error',
          message: `migration folder lacks timestamp prefix`,
          path: rel(root, join(dir, name)),
        });
        continue;
      }
      const ts = match[1];
      if (ts.length !== 14) {
        issues.push({
          severity: 'error',
          message: `migration timestamp must be YYYYMMDDHHmmss (14 digits), got ${ts.length}`,
          path: rel(root, join(dir, name)),
        });
      }
      if (seen.has(ts)) {
        // Two migrations at the same timestamp still order deterministically
        // by directory name, so Prisma migrate works — but it signals a
        // branch-coordination collision. Warn so the offending branch can
        // bump by a second before merge; not fatal.
        issues.push({
          severity: 'warn',
          message: `duplicate migration timestamp: ${ts} — bump one by 1 second to disambiguate`,
          path: rel(root, join(dir, name)),
        });
      }
      seen.add(ts);
      if (prev && ts < prev) {
        issues.push({
          severity: 'error',
          message: `migration timestamp goes backwards: ${ts} < ${prev}`,
          path: rel(root, join(dir, name)),
        });
      }
      prev = ts;

      const sqlPath = join(dir, name, 'migration.sql');
      try {
        await stat(sqlPath);
      } catch {
        issues.push({
          severity: 'error',
          message: `migration is missing migration.sql`,
          path: rel(root, sqlPath),
        });
      }
    }
    return { issues };
  },
};
