import { defineConfig } from 'vitest/config';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
    globals: false,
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
