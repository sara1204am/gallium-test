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
    // passes and can only move up. The worker is mostly integration-style job
    // handlers (ocr/whisper/pdf-parse/…) exercised end-to-end, not unit-tested,
    // hence the lower floor. North-star stays 70/60/60 (docs/quality-audit-2026-06-27.md).
    coverage: {
      provider: 'v8',
      reporter: ['text-summary', 'json-summary'],
      include: ['src/**'],
      exclude: ['**/*.test.ts', '**/*.d.ts'],
      thresholds: { lines: 11, branches: 43, functions: 30 },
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
