import { defineConfig } from 'vitest/config';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
    globals: false,
    // Operational RATCHET — set just under current measured coverage so the gate
    // passes and can only move up. Job/adapter/service unit sweeps lifted the
    // worker (testable scope, infra excluded below) to ~86% lines / 71% branches
    // / 94% functions. North-star 70/60/60 (docs/quality-audit-2026-06-27.md).
    coverage: {
      provider: 'v8',
      reporter: ['text-summary', 'json-summary'],
      include: ['src/**'],
      exclude: [
        '**/*.test.ts',
        '**/*.d.ts',
        // Untestable infrastructure — process bootstrap, raw-`ws` server/hub,
        // toad-scheduler wiring, and client singletons. No unit-testable business
        // logic; exercised only end-to-end. Coverage measures TESTABLE code.
        'src/index.ts',
        'src/env.ts',
        'src/ws/**',
        'src/scheduler/**',
        'src/redis.ts',
        'src/prisma.ts',
        'src/storage.ts',
        'src/logger.ts',
        'src/chromium.ts',
        'src/bull-board.ts',
        'src/mcp-runtime.ts',
      ],
      thresholds: { lines: 84, branches: 69, functions: 92 },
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
