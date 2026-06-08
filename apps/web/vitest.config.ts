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
    globals: false,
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
