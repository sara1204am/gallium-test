import { defineConfig } from 'vitest/config';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// Integration project: `*.integration.test.ts` only, driving real Prisma against
// the `DATABASE_URL_TEST` Postgres. Run with `pnpm test:integration`
// (provision the DB first: `pnpm db:test:setup`). Coverage is scoped to the
// repository layer — the thing these tests exist to exercise.
export default defineConfig({
  test: {
    environment: 'node',
    setupFiles: ['./vitest.setup.ts'],
    include: ['src/**/*.integration.test.ts'],
    globals: false,
    // Shared test DB → run files serially for deterministic isolation. Each test
    // already rolls back, but serial avoids cross-file transaction contention.
    fileParallelism: false,
    coverage: {
      provider: 'v8',
      reporter: ['text-summary', 'json-summary'],
      include: ['src/server/repositories/**'],
      exclude: ['**/*.test.{ts,tsx}', '**/*.d.ts'],
      // Ratchet just under current repository coverage (81% lines / 72% branches
      // / 96% functions) — only moves up as more repo integration tests land.
      thresholds: { lines: 78, branches: 70, functions: 90 },
    },
  },
  resolve: {
    alias: {
      '@': path.resolve(__dirname, 'src'),
      '@ga10/shared': path.resolve(__dirname, '../../packages/shared/src'),
      'server-only': path.resolve(__dirname, 'vitest-server-only-shim.ts'),
    },
  },
});
