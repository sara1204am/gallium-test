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
      exclude: ['**/*.test.{ts,tsx}', '**/*.d.ts', '**/*.types.ts'],
      // Operational RATCHET — set just under the current measured coverage so the
      // gate passes and can only move UP (raise these as coverage climbs). The
      // long-term NORTH-STAR remains lines:70 / branches:60 / functions:60 (see
      // docs/quality-audit-2026-06-27.md). The services test sweep lifted the
      // scoped layers to ~34.5% lines / ~67% branches / ~46% functions.
      thresholds: { lines: 33, branches: 64, functions: 45 },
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
