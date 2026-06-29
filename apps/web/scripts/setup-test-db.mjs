// Provision the integration test database: create it if missing, then apply
// migrations. Idempotent. Local default targets the dev pgvector container
// (ga10-postgres on 5433) using a separate `ga10_test` database; override with
// DATABASE_URL_TEST. In CI the Postgres service container pre-creates the DB, so
// the create step is a best-effort no-op there.
import { execSync } from 'node:child_process';

const url =
  process.env.DATABASE_URL_TEST ||
  'postgresql://ga10:ga10dev@localhost:5433/ga10_test';

const dbName = new URL(url).pathname.replace(/^\//, '');

// Best-effort create via the dev container (ignored when not present / already exists / in CI).
try {
  execSync(
    `docker exec ga10-postgres psql -U ga10 -d postgres -c "CREATE DATABASE ${dbName}"`,
    { stdio: 'ignore' },
  );
  console.log(`[test-db] created database ${dbName}`);
} catch {
  // already exists, or no local container — migrate deploy will fail loudly if
  // the DB genuinely isn't reachable.
}

console.log(`[test-db] applying migrations to ${dbName} …`);
execSync('prisma migrate deploy', {
  stdio: 'inherit',
  env: { ...process.env, DATABASE_URL: url },
});
console.log('[test-db] ready');
