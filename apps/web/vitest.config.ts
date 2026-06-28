import { defineConfig } from 'vitest/config';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  // RTL component tests (`.test.tsx`) use JSX. Esbuild's `automatic` runtime
  // means test files do not need `import React` and matches the app's React 19
  // setup. Per-file `// @vitest-environment jsdom` opts component tests into a
  // DOM; the suite default stays `node`.
  esbuild: { jsx: 'automatic' },
  test: {
    environment: 'node',
    setupFiles: ['./vitest.setup.ts'],
    // Co-located source tests (`src/**`) plus the Sync v2 security/unit suites
    // that live under `tests/unit/**` (AUTH-002/005/006/008 + future phases).
    include: ['src/**/*.test.ts', 'src/**/*.test.tsx', 'tests/**/*.test.ts', 'tests/**/*.test.tsx'],
    // Integration tests (real test DB) run via vitest.integration.config.ts, not
    // the fast unit suite.
    exclude: ['**/node_modules/**', '**/*.integration.test.ts'],
    globals: false,
    coverage: {
      provider: 'v8',
      reporter: ['text-summary', 'json-summary'],
      // Unit-coverage thresholds apply to non-UI logic. React components/pages
      // are exercised by Playwright E2E (see .claude/rules/testing.md), not unit
      // tests, so instrumenting the full `src/**` UI tree would make the gate
      // measure ~290k lines it was never meant to cover. Scope it to the
      // server/business/HTTP layers instead.
      include: ['src/server/**', 'src/lib/**', 'src/app/api/**'],
      exclude: [
        '**/*.test.{ts,tsx}',
        '**/*.d.ts',
        '**/*.types.ts',
        // Untestable by unit tests — binary/React render engines (golden-file
        // territory, exercised via E2E) and a pure ISO-data constant list.
        // Coverage measures TESTABLE code.
        'src/server/reports/engine/docx-engine.ts',
        'src/server/reports/engine/frontend-engine.ts',
        'src/lib/constants/countries.ts',
        // BullMQ producer definitions — thin `new Queue(name, { connection })` +
        // job-data types, no business logic (the web counterpart of the worker's
        // excluded queue singletons).
        'src/server/queues/**',
      ],
      // Operational RATCHET — set just under current UNIT coverage so the gate
      // passes and can only move UP. Repository-layer coverage is gated
      // separately by vitest.integration.config.ts (real test DB); COMBINED
      // COMBINED unit+integration scoped coverage is ~85% lines / 82% branches /
      // 89% functions over TESTABLE code — render engines, ISO data, and thin
      // BullMQ producer defs excluded (see docs/quality-audit-2026-06-27.md).
      // Every module bucket is ≥B. North-star (70/60/60) exceeded.
      thresholds: { lines: 72, branches: 78, functions: 78 },
    },
  },
  resolve: {
    alias: {
      '@': path.resolve(__dirname, 'src'),
      '@ga10/shared': path.resolve(__dirname, '../../packages/shared/src'),
      // `server-only` is a Next.js compile-time guard with no Node runtime.
      // Aliasing it to a no-op lets `'use server'`-style modules load in tests.
      'server-only': path.resolve(__dirname, 'vitest-server-only-shim.ts'),
    },
  },
});
