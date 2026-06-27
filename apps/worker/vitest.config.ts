import { defineConfig } from 'vitest/config';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
    globals: false,
    // NOTE: `@vitest/coverage-v8` is NOT installed in this workspace, so
    // `vitest run --coverage` currently errors (ERR_LOAD_URL). Add the devDep to
    // apps/worker to activate this block. Thresholds mirror the agreed audit
    // targets (docs/quality-audit-2026-06-27.md). See the report's Coverage gap.
    coverage: {
      provider: 'v8',
      reporter: ['text-summary', 'json-summary'],
      include: ['src/**'],
      exclude: ['**/*.test.ts', '**/*.d.ts'],
      thresholds: { lines: 70, branches: 60, functions: 60 },
    },
  },
  resolve: {
    // Sub-path aliases first (more specific) so Vitest matches them before the
    // bare '@ga10/shared' prefix alias.
    alias: {
      '@ga10/shared/report-canvas/expression': path.resolve(
        __dirname,
        '../../packages/shared/src/report-canvas/expression',
      ),
      '@ga10/shared/types/form-engine': path.resolve(
        __dirname,
        '../../packages/shared/src/types/form-engine',
      ),
      '@ga10/shared': path.resolve(__dirname, '../../packages/shared/src'),
    },
  },
});
